"""Reproduce the Visible Human organ layer in a scratch directory with the public cache.

Run with the atlas environment and point --python at the separate model environment.
Only use the reference archive verified by visible_human.prepare. Source images are
historical adaptations, courtesy of the U.S. National Library of Medicine.
"""
import argparse
import os
from pathlib import Path
import tempfile

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

import soma
from tools.atlas import body_layers, segment
from tools.atlas import visible_human as vh


def stack(group, contrast):
    """Native grids from the scanner headers, in DICOM left/posterior/superior order."""
    src = [np.asarray(Image.open(p), dtype=np.float32) for p in vh.files(group, contrast).values()]
    if group == 1:
        affine = [[0,0,260/256,-129.4921875], [0,260/256,0,-161.0921875],
                  [-5,0,0,85.1], [0,0,0,1]]
        pixels = np.stack(src)
    elif group == 4:
        affine = [[0,0,1.875,-239.0625], [0,-4,0,108], [-1.875,0,0,39.0625], [0,0,0,1]]
        pixels = np.stack(src).transpose(1,0,2)
    else:
        raise ValueError('Use only head or chest and abdomen.')
    return dict(pixels=pixels, affine=np.asarray(affine), inverted=False)


def positions(group):
    frames, offset = {}, 0
    for g, region, a, b, count, end in vh.TOUR:
        if g == group:
            for j,r in enumerate(np.rint(np.linspace(a,b,count)).astype(int)):
                frames[offset+j]=int(r)
        offset+=count
    return frames


def main_component(labels, code):
    parts,n = ndi.label(labels==code)
    if not n:
        raise ValueError('Expected label missing')
    return parts==np.bincount(parts.ravel())[1:].argmax()+1


def plane(mask, group, k):
    if group==1:
        area=mask[k].copy()
    else:
        # Same plane centres and orientation as the displayed coronal reformat.
        p=(127.5-np.arange(256))*1.875/4 + 34.5
        yy,xx=np.meshgrid(p,np.arange(256),indexing='ij')
        area=ndi.map_coordinates(mask[k], [yy,xx], order=0)
    blank=vh.mask_area(group,k)
    if blank is not None:
        area[blank]=False
    return area


# Only include labels reviewed on the native series and tour previews.
CHOICES = {
    1:[(50,'Brain')],
    4:[(11,'Right lung'),(10,'Left lung'),(22,'Heart'),(5,'Liver'),
       (1,'Spleen'),(6,'Stomach'),(2,'Right kidney'),(3,'Left kidney')]
}


def layers(group, labels, tour):
    ref=positions(group)
    rows=list(ref.values())
    levels=[tour[i]['level'] for i in ref]
    spacing=(5,260/256,260/256) if group==1 else (1.875,4,1.875)
    for code,name in CHOICES[group]:
        mask=main_component(labels,code)
        paths={}
        for i,k in ref.items():
            curves=body_layers.contour(plane(mask,group,k))
            if curves:
                paths[str(i)]=curves
        if not paths:
            raise ValueError('No unmasked views for '+name)
        # Coronal source planes run posterior to anterior, unlike display rows.
        display = mask if group==1 else mask[:,::-1,:]
        yield dict(name=name,paths=paths,**body_layers.surface(display,spacing,rows,levels,
                  sigma_mm=1.65 if group==1 else 2.0))


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--python',type=Path,required=True)
    parser.add_argument('--weights',type=Path,required=True)
    args=parser.parse_args()
    os.umask(0o077)
    vh.prepare(False)
    tour=vh.build()
    result=[]
    with tempfile.TemporaryDirectory() as work:
        for group in CHOICES:
            series=stack(group,'t')
            labels=segment.infer(Path(work),series,args.python,args.weights)
            if labels.shape!=series['pixels'].shape or labels.dtype!=np.uint8:
                raise ValueError('Check the model output')
            result.extend(layers(group,labels,tour))
    soma.save(Path('nlm-organs.json'),soma.encode(result))
    print('Review outlines before using these display copies.')


if __name__=='__main__':
    main()
