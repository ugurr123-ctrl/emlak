import os, json, hashlib, urllib.request, urllib.error, http.cookiejar
BASE=os.environ.get('MULKPRO_TEST_URL','http://127.0.0.1:3195')
TOKEN=os.environ['MULKPRO_SETUP_TOKEN']
def client():return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
def call(c,path,method='GET',body=None,origin=BASE,expected=200,media=False):
    headers={'Origin':origin} if method!='GET' else {}
    if body is not None:
        if media:headers['Content-Type']='application/octet-stream'
        else:headers['Content-Type']='application/json';body=json.dumps(body).encode()
    q=urllib.request.Request(BASE+'/api/cloud/'+path,data=body,headers=headers,method=method)
    try:
        with c.open(q,timeout=15) as r:
            assert r.status==expected,(path,r.status); return r.read() if media and method=='GET' else json.loads(r.read())
    except urllib.error.HTTPError as e:
        assert e.code==expected,(path,e.code,e.read());return json.loads(e.read())
A,B,C=client(),client(),client()
assert call(A,'status')['setupAvailable']
assert call(A,'workspace',expected=401)['error']
assert call(A,'register','POST',{'email':'qa@example.invalid','password':'qa-test-password-123','token':TOKEN},origin='https://wrong.invalid',expected=403)
owner=call(A,'register','POST',{'email':'qa@example.invalid','password':'qa-test-password-123','token':TOKEN})['account']
assert owner['role']=='owner'
call(B,'register','POST',{'email':'qa2@example.invalid','password':'qa-test-password-123','token':TOKEN},expected=403)
call(B,'login','POST',{'email':'qa@example.invalid','password':'incorrect-password'},expected=401)
assert call(B,'login','POST',{'email':'qa@example.invalid','password':'qa-test-password-123'})['account']['id']==owner['id']
print('PASS registration, login, one-time setup, origin policy')
data=b'qa-original-binary-media-20261224'; ref=hashlib.sha256(data).hexdigest()
assert call(A,'media/missing','POST',{'refs':[ref]})['missing']==[ref]
call(A,'media/'+ref,'PUT',b'invalid',expected=400,media=True)
call(A,'media/'+ref,'PUT',data,media=True)
assert call(B,'media/'+ref,media=True)==data
assert call(A,'media/missing','POST',{'refs':[ref]})['missing']==[]
records={k:[] for k in ['agencies','properties','owners','customers','appointments','quickNotes','savedFilters','drafts','mediaBlobs']}
records['agencies']=[{'id':'agency_primary','agencyName':'QA agency'}]
records['properties']=[{'id':'qa-property','agencyId':'agency_primary','title':'PRIVATE-QA-TITLE'}]
records['mediaBlobs']=[{'id':'qa-media','agencyId':'agency_primary','propertyId':'qa-property','size':len(data),'originalRef':ref}]
workspace={'schema':2,'records':records}
first=call(A,'workspace','PUT',{'baseVersion':0,'workspace':workspace});assert first['version']==1
assert first['propertyAttribution']==[{'id':'qa-property','createdByAccountId':owner['id'],'createdByEmail':'qa@example.invalid'}]
records['properties'][0].update(first['propertyAttribution'][0])
assert call(B,'workspace')['workspace']==workspace
assert call(B,'workspace','PUT',{'baseVersion':0,'workspace':workspace},expected=409)['version']==1
records['properties'][0]['title']='PRIVATE-QA-TITLE-2'
assert call(B,'workspace','PUT',{'baseVersion':1,'workspace':workspace})['version']==2
assert call(A,'workspace')['workspace']['records']['properties'][0]['title']=='PRIVATE-QA-TITLE-2'
print('PASS media digest, same-account multi-device and optimistic conflict')
invite=call(A,'invite','POST',{})['token']
member=call(C,'register','POST',{'email':'other@example.invalid','password':'qa-test-password-456','token':invite})['account']
assert member['id']!=owner['id']
assert call(C,'workspace')['workspace'] is None
call(C,'media/'+ref,expected=404)
call(C,'workspace','PUT',{'baseVersion':0,'workspace':workspace},expected=400)
call(C,'invite','POST',{},expected=403)
call(client(),'register','POST',{'email':'again@example.invalid','password':'qa-test-password-789','token':invite},expected=403)
call(A,'logout','POST',{})
call(A,'workspace',expected=401)
assert call(B,'workspace')['version']==2
print('PASS isolated account, single-use invite, session revocation')
