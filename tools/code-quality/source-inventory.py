#!/usr/bin/env python3
"""Reproducible source inventory; pattern hits are review leads, NOT findings."""
import hashlib,json,re
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
PATTERNS={
 'dynamic_code':r'\beval\s*\(|new\s+Function\s*\(',
 'html_insertion':r'dangerouslySetInnerHTML|\.innerHTML\s*=',
 'process_execution':r'child_process|\bexecSync\s*\(|\bspawn\s*\(',
 'raw_sql':r'sql\.raw\s*\(',
 'redirect':r'location\.(?:assign|replace)\s*\(|c\.redirect\s*\(',
}
files=[]
for base in ['backend/src','frontend/src']:
 for p in sorted((ROOT/base).rglob('*')):
  if not p.is_file():continue
  raw=p.read_bytes();text=raw.decode('utf-8',errors='replace')
  files.append({'path':str(p.relative_to(ROOT)),'bytes':len(raw),'lines':len(text.splitlines()),'sha256':hashlib.sha256(raw).hexdigest(),'automatedPatternScreen':{name:[text.count('\n',0,m.start())+1 for m in re.finditer(pattern,text)] for name,pattern in PATTERNS.items() if re.search(pattern,text)},'humanReview':'Not certified: inventory/automated screening is not a line-by-line audit.'})
report={'scope':'All files under backend/src and frontend/src. Imported/generated files included in inventory; not necessarily manually reviewed or reformatted.','files':files,'totalFiles':len(files),'totalLines':sum(f['lines']for f in files),'warning':'Pattern absence is not evidence of security; pattern matches are not proof of a vulnerability.'}
p=ROOT/'docs/security/source-inventory.json';p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({k:report[k]for k in['totalFiles','totalLines']}))
