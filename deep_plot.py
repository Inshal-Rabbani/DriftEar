"""Regenerate the comparison figure from the checked dashboard export."""
import json
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.lines import Line2D
from matplotlib.font_manager import FontProperties

from deep_model import ROOT
from deep_report import NAMES

BG, LINE = '#faf8f3', '#e4dcda'
INK, GREY, SIGNAL = '#30192e', '#675962', '#ee4b16'
FIELDS = [('accuracy', 'Accuracy'), ('fpr','False alarm rate'), ('recall','Recall')]


def make_chart(summary, output):
    fig = plt.figure(figsize=(13.4, 8.4), facecolor=BG)
    def label(x, y, value, size=11, color=INK, weight='normal', ha='left'):
        face = 'Fraunces_400Regular' if size>=20 else ('Manrope_700Bold' if weight=='bold' else 'Manrope_400Regular')
        prop = FontProperties(fname=str(ROOT/(face+'.ttf')), size=size)
        fig.text(x, y, value, ha=ha, va='center', fontproperties=prop, color=color)
    def line(x1,x2,y,color=LINE,width=1):
        fig.add_artist(Line2D([x1,x2], [y,y], transform=fig.transFigure, color=color,
                              solid_capstyle='round', lw=width))
    label(.042,.944,'DriftEar     /     Machine screening',11,INK,'bold')
    label(.956,.944,'DCASE 2020    ·    10,868 clips    ·    23 devices',11,GREY,'bold','right')
    label(.04,.859,'Machine sound detection',30,INK)
    line(.043,.957,.805)
    old, new = summary['all']['opening'], summary['all']['blend_90']
    for i,(field,title) in enumerate(FIELDS):
        x=.044+i*.315
        label(x,.765,title,11,GREY,'bold')
        label(x,.707,f'{new[field]:.2%}',26,INK)
        label(x+.264,.727,f"from {old[field]:.2%}",11,INK,'normal','right')
        label(x+.264,.686,f"{100*(new[field]-old[field]):+.2f} pp",11,INK,'bold','right')
    line(.043,.957,.650)
    label(.044,.596,'Results by machine type',14,INK,'bold')
    line(.534,.557,.596,INK,5)
    label(.567,.596,'Original',10,GREY)
    line(.678,.701,.596,SIGNAL,5)
    label(.711,.596,'Deep ensemble at P90',10,INK)
    label(.044,.539,'MACHINE',9.5,GREY,'bold')
    for i,(_,title) in enumerate(FIELDS):
        label(.213+i*.257,.539,title.upper(),9.5,GREY,'bold')
    line(.043,.957,.515)
    for j,(machine,name) in enumerate(NAMES.items()):
        y=.477-.065*j
        label(.044,y,name,11,INK,'bold')
        for i,(field,title) in enumerate(FIELDS):
            x=.213+i*.257
            for key,delta,shade in [('opening',.010,INK),('blend_90',-.010,SIGNAL)]:
                v=summary[machine][key][field]
                line(x,x+.154,y+delta,LINE,4.7)
                line(x,x+.154*v,y+delta,shade,4.7)
                label(x+.226,y+delta,f'{v:.1%}',9.3,'#b33309' if delta<0 else INK,'bold' if delta<0 else 'normal','right')
    line(.043,.957,.106)
    label(.044,.071,'Accuracy and recall are better when higher. Fewer false alarms are better. Changes use percentage points (pp).',10,GREY)
    label(.044,.040,'The original detector uses the opening 4 s. The new model learns from normal training clips of the same machine ID.',10,GREY)
    fig.savefig(output,dpi=160,facecolor=BG)
    plt.close(fig)


if __name__ == '__main__':
    results = json.loads((ROOT/'neural_metrics.json').read_text())
    make_chart(results['summary'], ROOT/'neural_comparison.png')
