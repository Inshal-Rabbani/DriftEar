"""Regenerate the comparison figure from the checked dashboard export."""
import json
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.lines import Line2D
from matplotlib.patches import FancyBboxPatch

from deep_model import ROOT
from deep_report import NAMES

BG, PANEL, LINE = '#0a1520', '#122232', '#253849'
INK, GREY, OLD = '#f4f8fe', '#a5bbcb', '#879fbb'
MINT, AMBER, SKY = '#71ebc9', '#ffb783', '#90c5ff'
FIELDS = [('accuracy', 'Accuracy', MINT), ('fpr','False alarm rate', AMBER), ('recall','Recall', SKY)]


def make_chart(summary, output):
    fig = plt.figure(figsize=(13.4, 8.4), facecolor=BG)
    def label(x, y, value, size=11, color=INK, weight='normal', ha='left'):
        fig.text(x, y, value, ha=ha, va='center', fontsize=size, color=color, weight=weight)
    def line(x1,x2,y,color=LINE,width=1):
        fig.add_artist(Line2D([x1,x2], [y,y], transform=fig.transFigure, color=color,
                              solid_capstyle='round', lw=width))
    def box(x,y,w,h):
        fig.add_artist(FancyBboxPatch((x,y),w,h, boxstyle='round,pad=0.008,rounding_size=0.013',
                       transform=fig.transFigure, facecolor=PANEL, edgecolor=LINE))
    label(.042,.944,'DRIFTEAR   /   MACHINE SCREENING',10,MINT,'bold')
    label(.956,.944,'DCASE 2020    ·    10,868 CLIPS    ·    23 DEVICES',10,GREY,'bold','right')
    label(.04,.867,'How did the neural detector change the alarms?',23,INK,'bold')
    old, new = summary['all']['opening'], summary['all']['blend_90']
    for i,(field,title,color) in enumerate(FIELDS):
        x=.048+i*.313
        box(x,.657,.278,.14)
        label(x+.014,.764,title.upper(),10,GREY,'bold')
        label(x+.012,.711,f'{new[field]:.2%}',23,color,'bold')
        label(x+.259,.72,f"from {old[field]:.2%}",10.6,INK,'normal','right')
        label(x+.259,.685,f"{100*(new[field]-old[field]):+.2f} pp",10.6,color,'bold','right')
    label(.044,.596,'Results by machine type',14,INK,'bold')
    line(.534,.557,.596,OLD,5)
    label(.567,.596,'Original',10,GREY)
    line(.678,.685,.596,MINT,5)
    line(.686,.693,.596,AMBER,5)
    line(.694,.701,.596,SKY,5)
    label(.711,.596,'Deep ensemble at P90',10,INK)
    label(.044,.539,'MACHINE',9.5,GREY,'bold')
    for i,(_,title,_) in enumerate(FIELDS):
        label(.213+i*.257,.539,title.upper(),9.5,GREY,'bold')
    line(.043,.957,.515)
    for j,(machine,name) in enumerate(NAMES.items()):
        y=.477-.065*j
        label(.044,y,name,11,INK,'bold')
        for i,(field,title,color) in enumerate(FIELDS):
            x=.213+i*.257
            for key,delta,shade in [('opening',.010,OLD),('blend_90',-.010,color)]:
                v=summary[machine][key][field]
                line(x,x+.154,y+delta,LINE,4.7)
                line(x,x+.154*v,y+delta,shade,4.7)
                label(x+.226,y+delta,f'{v:.1%}',9.3,shade,'bold' if delta<0 else 'normal','right')
    line(.043,.957,.106)
    label(.044,.071,'Accuracy and recall are better when higher. Fewer false alarms are better. Changes use percentage points (pp).',10,GREY)
    label(.044,.040,'The original detector uses the opening 4 s. The new model learns from normal training clips of the same machine ID.',10,GREY)
    fig.savefig(output,dpi=160,facecolor=BG)
    plt.close(fig)


if __name__ == '__main__':
    results = json.loads((ROOT/'neural_metrics.json').read_text())
    make_chart(results['summary'], ROOT/'neural_comparison.png')
