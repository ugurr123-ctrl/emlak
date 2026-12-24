"""Synthetic-only test for new domain and legacy native origin."""
import json, os, urllib.request, urllib.error, http.cookiejar
base=os.environ['MULKPRO_TEST_URL']
alias=os.environ['MULKPRO_ORIGIN_ALIASES']
token=os.environ['MULKPRO_SETUP_TOKEN']
c=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
def post(path,origin,body,expected):
    req=urllib.request.Request(base+'/api/cloud/'+path,data=json.dumps(body).encode(),headers={'Origin':origin,'Content-Type':'application/json'},method='POST')
    try:
        with c.open(req,timeout=10) as r:
            assert r.status==expected,(r.status,expected);return json.loads(r.read())
    except urllib.error.HTTPError as e:
        assert e.code==expected,(e.code,expected,e.read());return json.loads(e.read())
body={'email':'origin-qa@example.invalid','password':'test-only-password-981','token':token}
post('register','https://untrusted.example.invalid',body,403)
post('register',alias+'.untrusted.example.invalid',body,403)
assert post('register',base,body,200)['account']['role']=='owner'
post('logout',alias,{},200)
assert post('login',alias,{'email':body['email'],'password':body['password']},200)['account']['role']=='owner'
post('logout','https://untrusted.example.invalid',{},403)
post('logout',base,{},200)
print('PASS primary/legacy login, logout and exact origin allowlist; foreign origins denied')
