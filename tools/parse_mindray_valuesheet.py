"""Mindray ClinChem Multi Control Value Sheet PDF -> JSON (사용법: python3 -I parse_mindray_valuesheet.py *.pdf)"""
import pdfplumber, re, json, sys
NUM=re.compile(r'^-?\d+(\.\d+)?$')
UNITS={'g/dL','U/L','mg/dL','ug/dL','IU/mL','mmol/L','umol/L','µmol/L','mEq/L'}
def parse(path):
    out={'file':path.split('/')[-1],'items':[]}
    with pdfplumber.open(path) as pdf:
        for pi,page in enumerate(pdf.pages):
            page=page.dedupe_chars(tolerance=1)
            words=page.extract_words(keep_blank_chars=False,use_text_flow=False,x_tolerance=1)
            text=page.extract_text()
            if pi==0:
                m=re.search(r'Level\s*(\d)',text); out['level']=m.group(1)
                m=re.search(r'Lot\.\s*(\d+)',text); out['lot']=m.group(1)
                m=re.search(r'Exp\.\s*([\d-]+)',text); out['exp']=m.group(1)
                m=re.search(r'\((BS-[^)]*)\)\s*$',text.split('\n')[0]); out['range']=m.group(1) if m else None
            # header models
            models=[w for w in words if re.match(r'^BS-',w['text']) and w['top']<200 and '~' not in w['text']]
            models.sort(key=lambda w:w['x0'])
            meanx=[ (w['x0']+w['x1'])/2 for w in words if w['text']=='Mean']
            sdx=[ (w['x0']+w['x1'])/2 for w in words if w['text']=='SD' and w['top']<200]
            meanx.sort(); sdx.sort()
            assert len(meanx)==len(models)==len(sdx),(len(meanx),len(models),len(sdx))
            hdr_bottom=max(w['bottom'] for w in words if w['text']=='Mean')
            body=[w for w in words if w['top']>hdr_bottom+1 and '페이지' not in w['text'] and w['text'] not in('3페이지','중')]
            rng=[w for w in body if w['text'].startswith('Range')]
            rtops=sorted(set(round(w['top']) for w in rng))
            unitw=[w for w in words if w['text']=='Unit'][0]
            methw=[w for w in words if w['text']=='Method'][0]
            prev=hdr_bottom
            for rt in rtops:
                span=[w for w in body if prev< w['top'] <= rt+3]
                datan=[w for w in span if NUM.match(w['text']) and abs(w['top']-rt)>3]
                left=[w for w in span if w['x1']<methw['x0']-2 and not NUM.match(w['text'])]
                name=' '.join(w['text'] for w in sorted(left,key=lambda w:(round(w['top']),w['x0'])))
                unit=[w['text'] for w in span if w['text'] in UNITS]
                meth=[w for w in span if w['x0']>=methw['x0']-5 and not NUM.match(w['text']) and w['text'] not in UNITS and not w['text'].startswith('Range') and w['text'] not in('(','±','2SD',')','-')]
                meth=' '.join(w['text'] for w in sorted(meth,key=lambda w:(round(w['top']),w['x0'])) )
                vals={}
                cols=[(mo['text'],'mean',meanx[i]) for i,mo in enumerate(models)]+[(mo['text'],'sd',sdx[i]) for i,mo in enumerate(models)]
                for w in datan:
                    cx=(w['x0']+w['x1'])/2
                    best=min(cols,key=lambda c:abs(c[2]-cx))
                    vals.setdefault(best[0],{})[best[1]]=float(w['text'])
                rrow=sorted([w for w in span if abs(w['top']-rt)<=3 and NUM.match(w['text'])],key=lambda w:w['x0'])
                rng={}
                for i in range(0,len(rrow)-1,2):
                    cx=(rrow[i]['x0']+rrow[i+1]['x1'])/2
                    mo=min(range(len(models)),key=lambda k:abs((meanx[k]+sdx[k])/2-cx))
                    rng[models[mo]['text']]=(float(rrow[i]['text']),float(rrow[i+1]['text']))
                for mo in models:
                    v=vals.get(mo['text']) or {}
                    r=rng.get(mo['text'])
                    if r and r!=(0.0,0.0) and len(v)<2:
                        v={'mean':round((r[0]+r[1])/2,4),'sd':round((r[1]-r[0])/4,4),'fromRange':True}
                    if r==(0.0,0.0) or not r and not v: v=None
                    if v: v['low'],v['high']=(r if r else (None,None))
                    vals[mo['text']]=v
                out['items'].append({'item':name,'method':meth,'unit':unit[0] if unit else None,'values':{mo['text']:vals.get(mo['text']) for mo in models}})
                prev=rt+3
    return out
res=[parse(p) for p in sys.argv[1:]]
print(json.dumps(res,ensure_ascii=False,indent=1))
