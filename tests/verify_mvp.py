import subprocess, sys, os, re
d = os.path.dirname(os.path.abspath(__file__))
p = subprocess.run(['node', os.path.join(d, 'cases.js')], capture_output=True, text=True)
print(p.stdout + p.stderr)
html = open(os.path.join(d, '..', 'index.html'), encoding='utf-8').read()
ids = re.findall(r'id="(\w+)"', html)
js = open(os.path.join(d, '..', 'app.js'), encoding='utf-8').read()
need = ['employmentStatus','insuredYears','pastUsage','tuition','years','startDate','endDate','goalCertAndJob','goalWageUp5','goalCareerChange','under45Day','taxExcludedOverride','reskillingPayment','result']
missing = [i for i in need if i not in ids]
print('UI id check missing:', missing)
print('localStorage key ok:', 'bl037_reskilling_checker_v1' in js)
sys.exit(1 if p.returncode or missing or 'bl037_reskilling_checker_v1' not in js else 0)
