"""Exercise the local site with Playwright and installed Chrome. Never opens external pages."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import re
import os
from pathlib import Path
import shutil
from threading import Thread
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def snapshot(page, name, width):
    """Opt in with DRIFTEAR_PREVIEWS to capture the same local examples tested in CI."""
    folder = os.getenv('DRIFTEAR_PREVIEWS')
    if not folder:
        return
    page.evaluate("document.fonts.ready")
    target = Path(folder) / f'{name}-{width}.jpg'
    target.parent.mkdir(exist_ok=True, parents=True)
    page.screenshot(path=target, type='jpeg', quality=94, full_page=True)


def test_page(browser, origin, data, width):
    page = browser.new_page(viewport={'width': width, 'height': 990}, reduced_motion='reduce')
    errors = []
    page.on('pageerror', lambda error: errors.append(error))
    page.goto(origin)
    page.evaluate("document.fonts.ready")
    page.get_by_role('heading', name='Event 01', exact=True).wait_for()
    fits = 'document.documentElement.scrollWidth <= window.innerWidth'
    snapshot(page, 'sound-lab', width)
    assert page.evaluate(fits), ('lab layout', width)
    assert page.evaluate('''[...document.fonts].filter(f => f.status === "loaded")
                         .map(f => f.family).length >= 4'''), 'Local typefaces failed to load'
    page.locator('#events button').nth(1).click()
    page.get_by_role('heading', name='Event 02', exact=True).wait_for()
    page.locator('#events button').first.click()
    assert page.locator('#events svg').count() == 3
    page.get_by_role('link', name='Results', exact=True).click()
    page.locator('#benchmark').wait_for()
    page.get_by_role('link', name='Original detector', exact=True).click()
    page.locator('#dashboard').wait_for()
    snapshot(page, 'original', width)
    assert page.evaluate(fits), ('report layout', width)
    if width == 1400:
        for key, row in data.items():
            for field, option in zip(['group', 'ref', 'detector'], key.split('/'), strict=True):
                page.select_option('#' + field, option)
            counts = [int(x.replace(',', '')) for x in page.locator('td b').all_text_contents()]
            assert counts == [row[x] for x in ('tp', 'fn', 'fp', 'tn')], key
            accuracy = float(page.locator('#acc').inner_text().rstrip('%'))
            assert abs(accuracy - row['accuracy']*100) <= .05001, key
        print('Checked all 72 dashboard combinations')
    page.locator('#row-fan').click()
    assert page.locator('#group').input_value() == 'fan'
    page.get_by_text('Reset', exact=True).click()
    assert [page.locator('#'+k).input_value() for k in ('group','ref','detector')] == [
        'all', 'opening', 'hybrid']
    assert int(page.locator('#tp').text_content().replace(',', '')) == data['all/opening/hybrid']['tp']
    assert not errors, errors
    print(f'{width}px layout, row selection and reset passed')
    page.close()



def test_neural(browser, origin, width):
    page = browser.new_page(viewport={'width': width, 'height': 990}, reduced_motion='reduce')
    page.set_default_timeout(10000)
    errors = []
    page.on('pageerror', lambda e: errors.append(e))
    page.goto(origin.rstrip('/')+'/neural.html')
    page.locator('#benchmark').wait_for()
    fits = 'document.documentElement.scrollWidth <= window.innerWidth'
    snapshot(page, 'results', width)
    assert page.evaluate(fits), ('neural layout', width)
    summary = json.loads((ROOT/'neural_metrics.json').read_text())['summary']
    if width <= 680:
        assert page.locator('#compact').is_visible()
        assert page.locator('#compact tr').count() == 7
        assert page.locator('#compact tr').nth(1).locator('.focus').text_content() == '73.00%'
        assert page.locator('#compact').evaluate('e => e.scrollWidth <= e.clientWidth + 1')
    if width == 1400:
        for group in ['all','MIMII','ToyADMOS','fan','pump','slider','valve','ToyCar','ToyConveyor']:
            page.select_option('#cohort', group)
            for model in ['blend','neural','linear']:
                page.select_option('#mode', model)
                for cutoff in ['80','90','95','99']:
                    page.select_option('#cut', cutoff)
                    actual = [int(x.replace(',','')) for x in page.locator('#matrix b').all_text_contents()]
                    expected = summary[group][model+'_'+cutoff]
                    assert actual == [expected[k] for k in ('tp','fn','fp','tn')], (group,model,cutoff)
        print('Verified 108 neural comparison views')
    page.locator('#select-fan').click()
    page.locator('#reset').click()
    assert page.locator('#cohort').input_value() == 'all'
    assert page.locator('#cut').input_value() == '90'
    page.locator('#tabScanner').click()
    page.locator('#scanner').wait_for()
    snapshot(page, 'scanner', width)
    assert page.evaluate(fits), ('scanner layout', width)
    for kind in (['fan','pump','slider','valve','ToyCar','ToyConveyor'] if width==1400 else ['pump']):
        page.select_option('#kind', kind)
        assert page.locator('#deviceArt svg').count() == 1
        for button in ('healthy', 'fault'):
            page.locator('#'+button).click()
            page.locator('#outcome').wait_for()
            assert page.locator('#answer').text_content() in ['Flagged', 'No alarm']
            assert page.evaluate(fits), ('verdict layout', width, kind)
    if width == 1400:
        import io
        import random
        import wave
        # File parser exercise only. Synthetic inputs never enter the published metrics.
        fixture = io.BytesIO()
        with wave.open(fixture, 'wb') as wav:
            wav.setparams((1, 2, 16000, 0, 'NONE', 'NONE'))
            wav.writeframes(random.Random(68).randbytes(320000))
        page.select_option('#kind', 'pump')
        audio = page.locator('#audio')
        audio.set_input_files(dict(name='fixture.wav', mimeType='audio/wav', buffer=fixture.getvalue()))
        page.get_by_text('fixture.wav', exact=True).wait_for()
        page.locator('#outcome').wait_for()
        assert page.locator('#answer').text_content() in ['Flagged', 'No alarm']
        page.select_option('#sensitivity', '99')
        assert page.locator('#answer').text_content() in ['Flagged', 'No alarm']
        audio.set_input_files(dict(name='broken.wav', mimeType='audio/wav', buffer=b'invalid'))
        page.get_by_text('Use a 16 kHz mono WAV in uncompressed 16-bit PCM format.', exact=True).wait_for()
        assert page.locator('#outcome').is_hidden()
        print('WAV upload, rescore and invalid-file checks passed')
    page.locator('#tabResults').click()
    page.locator('#benchmark').wait_for()
    assert not errors,errors
    print(f'{width}px neural view and browser inference passed')
    page.close()



def test_import(browser, origin, width):
    """Run on generated noise only, in an isolated context with a simulated microphone."""
    import io
    import random
    import wave
    page = browser.new_page(viewport={'width':width,'height':990}, accept_downloads=True)
    page.set_default_timeout(15000)
    errors, requests = [], []
    page.on('pageerror', lambda e: errors.append(e))
    page.on('request', lambda req: requests.append((req.method, req.url)))
    page.goto(origin)
    page.get_by_role('heading', name='Event 01', exact=True).wait_for()
    file = page.locator('#file')
    def load(data):
        file.set_input_files(data)
        expect(file).to_be_enabled(timeout=15000)
    def fits():
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), ('track layout',width)
    def fixture(seconds):
        raw = io.BytesIO()
        with wave.open(raw,'wb') as wav:
            wav.setparams((1,2,16000,0,'NONE','NONE'))
            wav.writeframes(random.Random(21).randbytes(32000*seconds))
        return dict(name=f'noise-{seconds}.wav',mimeType='audio/wav',buffer=raw.getvalue())
    def ready():
        expect(file).to_be_enabled(timeout=15000)
    load(str(ROOT/'level-change.mp3'))
    page.get_by_text('level-change.mp3', exact=True).wait_for()
    page.locator('#changes button').first.wait_for()
    assert page.locator('#inspector').is_visible()
    fits()
    assert page.locator('#useTime').is_hidden()
    assert page.locator('#export').inner_text().strip() == 'Clip CSV'
    snapshot(page,'audio-import',width)
    if width==1400:
        with page.expect_download() as report:
            page.locator('#saveTrack').click()
        lines=report.value.path().read_text().splitlines()
        assert lines[0].startswith('start_seconds,end_seconds,rms_dbfs')
        assert len(lines) >= 81 and any(row.split(',')[5]=='1' for row in lines[1:])
    page.locator('#trackPlay').click()
    expect(page.locator('#where')).not_to_have_text(re.compile(r"^0:00\.0 /"))
    page.locator('#trackPlay').click()
    page.get_by_role('button',name='Play track',exact=True).wait_for()
    page.locator('#changes button').first.click()
    ready()
    page.select_option('#length','5')
    ready()
    assert page.locator('#useTime').is_visible()
    fits()
    if width==1400:
        load(fixture(112))
        assert page.locator('#length').input_value()=='60'
        page.locator('#seek').press('End')
        page.locator('#useTime').click()
        ready()
        assert '0:52.0' in page.locator('#rangeInfo').inner_text()
        with page.expect_download() as wav_pending:
            page.locator('#saveWav').click()
        with wave.open(str(wav_pending.value.path()),'rb') as stream:
            assert (stream.getframerate(),stream.getnchannels(),stream.getnframes()) == (16000,1,960000)
        with page.expect_download() as csv_pending:
            page.locator('#export').click()
        csv=csv_pending.value.path().read_text().splitlines()
        assert csv[0].endswith('track_seconds') and float(csv[1].split(',')[-1])==52.032
        print('112 second WAV, selection, WAV export and source-aligned CSV passed')
    load(fixture(2))
    assert page.locator('#inspector').is_hidden()
    assert page.locator('#saveTrack').is_visible()
    assert 'shorter' in page.locator('#rangeInfo').inner_text()
    load(dict(name='broken.mp3',mimeType='audio/mpeg',buffer=b'broken'))
    page.locator('#importInfo.warning').wait_for()
    assert page.locator('#filename').inner_text()=='noise-2.wav'
    page.locator('#clearTrack').click()
    page.get_by_role('heading',name='Event 01',exact=True).wait_for()
    if width==1400:
        # A real MediaRecorder fed by browser-generated noise, never a hardware device.
        page.evaluate("""() => {
            window.testStreams=[];
            navigator.mediaDevices.getUserMedia=async()=>{
                const context=new AudioContext();
                await context.resume();
                const sink=context.createMediaStreamDestination();
                const src=context.createBufferSource();
                src.buffer=context.createBuffer(1,context.sampleRate,context.sampleRate);
                const channel=src.buffer.getChannelData(0);
                for(let i=0;i<channel.length;i++)channel[i]=(Math.random()-.5)*.1;
                src.loop=true;src.connect(sink);src.start();
                window.testStreams.push(sink.stream);
                return sink.stream;
            };
        }""")
        for button in ['cancelMic','finishMic']:
            page.locator('#record').click()
            expect(page.locator('#finishMic')).to_be_enabled(timeout=15000)
            page.locator('#'+button).click()
            page.locator('#mic').wait_for(state='hidden')
            ready()
            assert page.evaluate("window.testStreams.every(s=>!s.active)")
        assert page.locator('#saveRecording').is_visible()
        assert 'Voice recording' in page.locator('#filename').inner_text()
        print('Simulated input, microphone cancellation, release and recorded playback file passed')
    assert not errors, errors
    assert all(method=='GET' and url.startswith((origin,'blob:','data:')) for method,url in requests), requests
    print(f'{width}px MP3 playback, WAV import, short clip, invalid file and reset passed')
    page.close()



def test_listening(browser, origin, width):
    import csv
    page=browser.new_page(viewport={'width':width,'height':990})
    page.set_default_timeout(9000)
    errors=[]
    page.on('pageerror', lambda error: errors.append(error))
    page.goto(origin+'/listening.html')
    expect(page.locator('#ba')).to_have_text('78.45%')
    snapshot(page,'listening',width)
    fits='document.documentElement.scrollWidth <= window.innerWidth'
    assert page.evaluate(fits)
    page.get_by_role('button',name=re.compile('^Speech')).click()
    expect(page.locator('#used')).to_have_text('400')
    page.select_option('#group','sound')
    page.select_option('#length','10')
    expect(page.locator('#used')).to_have_text('394')
    assert page.locator('#group').input_value()=='pooled'
    if width==1400:
        with (ROOT/'listening_metrics.csv').open() as f:
            rows=list(csv.DictReader(f))
        for r in rows:
            page.select_option('#length',r['seconds'])
            page.select_option('#which',r['detector'])
            page.select_option('#window',r['tolerance'])
            page.select_option('#group',r['domain'])
            for field,key in [('ba','balanced'),('hits','recall'),('fp','control_rate')]:
                value=float(page.locator('#'+field).inner_text().rstrip('%'))
                assert abs(value-100*float(r[key]))<.00501
        print('Checked all',len(rows),'sound lab result views')
    assert page.evaluate(fits)
    assert not errors, errors
    page.close()


if __name__ == '__main__':
    import subprocess
    import sys
    subprocess.run([sys.executable,str(ROOT/'listening_report.py'),str(ROOT),'--check'],check=True)
    subprocess.run(['node', '--test', str(ROOT/'track.test.mjs')], check=True)
    subprocess.run(['node', str(ROOT/'check_export.mjs')], check=True)
    data = json.loads((ROOT/'evaluation.json').read_text())
    handler = partial(QuietHandler, directory=str(ROOT))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as p:
        Thread(target=server.serve_forever, daemon=True).start()
        chrome = shutil.which('google-chrome') or shutil.which('chromium')
        browser = p.chromium.launch(executable_path=chrome, headless=True)
        try:
            for width in (1400, 390, 320):
                test_page(browser, f'http://127.0.0.1:{server.server_port}/', data, width)
                test_neural(browser, f'http://127.0.0.1:{server.server_port}', width)
            for width in (1400,390,320):
                test_listening(browser, f'http://127.0.0.1:{server.server_port}', width)
                test_import(browser, f'http://127.0.0.1:{server.server_port}/', width)
        finally:
            browser.close()
            server.shutdown()
