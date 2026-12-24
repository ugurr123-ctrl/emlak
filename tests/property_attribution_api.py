"""Synthetic cloud API test: first inserter is authenticated, never supplied by client."""
import os,json,urllib.request,urllib.error,http.cookiejar,copy
BASE=os.environ['MULKPRO_TEST_URL'].rstrip('/');TOKEN=os.environ['MULKPRO_SETUP_TOKEN'];PASS='test-attribution-12345'
def client():return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
def call(c,path,method='GET',body=None,account=None,workspace=None,expected=200):
    headers={'Origin':BASE}
    if account:headers['X-MulkPro-Account']=account
    if workspace:headers['X-MulkPro-Workspace']=workspace
    if body is not None: headers['Content-Type']='application/json';body=json.dumps(body).encode()
    req=urllib.request.Request(BASE+'/api/cloud/'+path,data=body,method=method,headers=headers)
    try:
        with c.open(req,timeout=20) as r:assert r.status==expected;return json.loads(r.read())
    except urllib.error.HTTPError as e:
        assert e.code==expected,(e.code,e.read());return None
A,B=client(),client();a=call(A,'register','POST',{'email':'owner-attr@example.invalid','password':PASS,'token':TOKEN})['account']['id']
records={k:[] for k in ['agencies','properties','owners','customers','appointments','quickNotes','savedFilters','drafts','mediaBlobs']};records['agencies']=[{'id':'agency_primary','agencyName':'Synthetic','pinLockEnabled':False}];records['properties']=[{'id':'owner-p','agencyId':'agency_primary','title':'OWNER','createdByAccountId':'spoof','createdByEmail':'fake@example.invalid'}]
w={'schema':2,'records':records};r=call(A,'workspace','PUT',{'baseVersion':0,'workspace':w});assert r['propertyAttribution'][0]['createdByAccountId']==a
code=call(A,'office/invite','POST',{'email':'staff-attr@example.invalid','role':'editor'})['token'];b=call(B,'register','POST',{'email':'staff-attr@example.invalid','password':PASS,'token':code})['account']['id']
call(A,'office/members/'+b+'/profile','PUT',{'displayName':'QA Çalışan'})
old=call(B,'workspace',account=b,workspace=a);current=old['workspace'];assert current['records']['properties'][0]['createdByEmail']=='owner-attr@example.invalid'
current['records']['properties'][0]['title']='Edited by employee';current['records']['properties'][0]['createdByAccountId']=b;current['records']['properties'].append({'id':'staff-p','agencyId':'agency_primary','title':'STAFF','createdByAccountId':a,'createdByEmail':'fake@example.invalid'})
r=call(B,'workspace','PUT',{'baseVersion':old['version'],'workspace':current},account=b,workspace=a);authors={x['id']:x for x in r['propertyAttribution']};assert authors['owner-p']['createdByAccountId']==a and authors['staff-p']['createdByAccountId']==b and authors['staff-p']['createdByName']=='QA Çalışan'
r=call(A,'workspace');rows={p['id']:p for p in r['workspace']['records']['properties']};assert rows['owner-p']['createdByAccountId']==a and rows['owner-p']['title']=='Edited by employee' and rows['staff-p']['createdByAccountId']==b and rows['staff-p']['createdByName']=='QA Çalışan'
print('PASS authenticated first creator, owner/employee edit and spoof prevention')
