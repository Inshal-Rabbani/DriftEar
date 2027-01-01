"""Exercise the local site with Playwright and installed Chrome. Never opens external pages."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import shutil
from threading import Thread
from playwright.sync_api import sync_playwright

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



if __name__ == '__main__':
    import subprocess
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
        finally:
            browser.close()
            server.shutdown()
