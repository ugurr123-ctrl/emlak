"""Run against a fresh synthetic cloud server, never production."""
import os,json,copy,re,hashlib,urllib.request,urllib.error,http.cookiejar,base64
BASE=os.environ.get('MULKPRO_TEST_URL','http://127.0.0.1:3197').rstrip('/')
TOKEN=os.environ['MULKPRO_SETUP_TOKEN'];PASS='office-qa-password-12345'
def client():return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
def call(c,path,method='GET',body=None,expected=200,account=None,workspace=None,media=False,origin=BASE):
    headers={'Origin':origin} if method!='GET' else {}
    if account:headers['X-MulkPro-Account']=account
    if workspace:headers['X-MulkPro-Workspace']=workspace
    if body is not None:
        if media:headers['Content-Type']='application/octet-stream'
        else:headers['Content-Type']='application/json';body=json.dumps(body).encode()
    q=urllib.request.Request(BASE+'/api/cloud/'+path,data=body,headers=headers,method=method)
    try:
        with c.open(q,timeout=20) as r:
            assert r.status==expected,(path,r.status,expected); return r.read() if media and method=='GET' else json.loads(r.read())
    except urllib.error.HTTPError as e:
        assert e.code==expected,(path,e.code,expected,e.read());return json.loads(e.read())
def register(c,email,code,expected=200):return call(c,'register','POST',{'email':email,'password':PASS,'token':code},expected=expected)
A,B,C,D,E=client(),client(),client(),client(),client()
a=register(A,'owner@example.invalid',TOKEN)['account']['id']
# Owner account and legacy isolated invite still work.
independent=call(A,'invite','POST',{})['token'];c=register(C,'other@example.invalid',independent)['account']['id']
call(A,'office/invite','POST',{'email':'staff@example.invalid'},expected=409)
records={k:[] for k in ['agencies','properties','owners','customers','appointments','quickNotes','savedFilters','drafts','mediaBlobs']}
records['agencies']=[{'id':'agency_primary','agencyName':'QA office','pinLockEnabled':True,'pinCodeHash':'owner-secret-qa'}]
records['properties']=[{'id':'p1','agencyId':'agency_primary','title':'SYNTHETIC OFFICE PROPERTY'}]
records['customers']=[{'id':'c1','agencyId':'agency_primary','fullName':'SYNTHETIC CUSTOMER'}]
original=b'office-media-synthetic';digest=hashlib.sha256(original).hexdigest()
records['mediaBlobs']=[{'id':'m1','agencyId':'agency_primary','propertyId':'p1','size':len(original),'originalRef':digest}]
workspace={'schema':2,'records':records}
call(A,'media/'+digest,'PUT',original,media=True)
uploaded=call(A,'workspace','PUT',{'baseVersion':0,'workspace':workspace});assert uploaded['version']==1
assert uploaded['propertyAttribution']==[{'id':'p1','createdByAccountId':a,'createdByEmail':'owner@example.invalid'}]
records['properties'][0].update(uploaded['propertyAttribution'][0])
assert call(C,'workspace')['workspace'] is None
call(C,'workspace',account=c,workspace=a,expected=403)
call(C,'workspace',workspace=a,expected=403)
call(C,'workspace',account=a,workspace=a,expected=401)
invite=call(A,'office/invite','POST',{'email':'Staff@example.invalid','role':'editor'})['token']
assert re.fullmatch(r'[0-9]{6}',invite)
assert len(call(A,'office/members')['invites'])==1
register(D,'wrong@example.invalid',invite,403)
b=register(B,'staff@example.invalid',invite)['account'];bid=b['id']
assert b['offices']==[{'id':a,'email':'owner@example.invalid','role':'editor'}]
assert call(B,'workspace')['workspace'] is None
assert call(B,'workspace',account=bid,workspace=bid)['workspace'] is None
assert call(B,'workspace',account=bid,workspace=a)['workspace']['records']['properties']==records['properties']
assert call(B,'media/'+digest,account=bid,workspace=a,media=True)==original
call(B,'media/'+digest,expected=404)
register(E,'staff@example.invalid',invite,403)
assert len(call(A,'office/members')['members'])==1
assert call(B,'status')['account']['offices'][0]['id']==a
assert call(B,'workspace/version',account=bid,workspace=a)['officeRole']=='editor'
print('PASS shared office join, email binding, unguessable scoped access, separate personal workspace, shared media, single use')
# API denies attempts from shared workspace to change administrator-level settings.
call(B,'office/members',account=bid,workspace=a,expected=403)
call(B,'office/invite','POST',{'email':'someone@example.invalid'},account=bid,workspace=a,expected=403)
call(B,'office/members/'+c,'DELETE',account=bid,workspace=a,expected=403)
call(B,'invite','POST',{},account=bid,workspace=a,expected=403)
staff=call(B,'workspace',account=bid,workspace=a)['workspace']
assert 'pinCodeHash' not in staff['records']['agencies'][0] and staff['records']['agencies'][0]['pinLockEnabled'] is False
modified=copy.deepcopy(staff);modified['records']['agencies'][0]['agencyName']='tampered'
call(B,'workspace','PUT',{'baseVersion':1,'workspace':modified},account=bid,workspace=a,expected=403)
modified=copy.deepcopy(staff);modified['records']['properties']=[]
call(B,'workspace','PUT',{'baseVersion':1,'workspace':modified},account=bid,workspace=a,expected=403)
modified=copy.deepcopy(staff);modified['records']['customers']=[]
call(B,'workspace','PUT',{'baseVersion':1,'workspace':modified},account=bid,workspace=a,expected=403)
staff['records']['properties'][0]['title']='STAFF EDIT';staff['records']['quickNotes']=[{'id':'n1','agencyId':'agency_primary','body':'shared note'}]
assert call(B,'workspace','PUT',{'baseVersion':1,'workspace':staff},account=bid,workspace=a)['version']==2
owner=call(A,'workspace')['workspace'];assert owner['records']['properties'][0]['title']=='STAFF EDIT';assert owner['records']['agencies'][0]['pinCodeHash']=='owner-secret-qa'
assert call(A,'workspace','PUT',{'baseVersion':1,'workspace':workspace},expected=409)['version']==2
assert call(B,'workspace')['workspace'] is None
print('PASS role enforcement, owner PIN hash redacted, team edits sync, optimistic conflict')
# A stale editor session cannot write after owner downgrades it; view remains available.
call(B,'office/members/'+bid+'/role','PUT',{'role':'editor'},account=bid,workspace=a,expected=403)
call(A,'office/members/'+bid+'/role','PUT',{'role':'owner'},expected=400)
call(A,'office/members/'+bid+'/role','PUT',{'role':'viewer'})
assert call(B,'workspace/version',account=bid,workspace=a)['officeRole']=='viewer'
assert call(B,'workspace',account=bid,workspace=a)['version']==2
assert call(B,'media/'+digest,account=bid,workspace=a,media=True)==original
call(B,'workspace','PUT',{'baseVersion':2,'workspace':staff},account=bid,workspace=a,expected=403)
new_binary=b'viewer attempted upload';new_digest=hashlib.sha256(new_binary).hexdigest()
call(B,'media/'+new_digest,'PUT',new_binary,account=bid,workspace=a,media=True,expected=403)
assert call(A,'media/missing','POST',{'refs':[new_digest]})['missing']==[new_digest]
assert call(A,'workspace')['version']==2
call(A,'office/members/'+bid+'/role','PUT',{'role':'editor'})
assert call(B,'workspace/version',account=bid,workspace=a)['officeRole']=='editor'
print('PASS immediate downgrade, read/media access retained, viewer write and media upload denied, owner-only role updates')
# Membership-scoped avatar/name: owner may set, change, delete; staff cannot read team listing or write profile.
photo='data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wAARCAEAAQADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDiqKKK7j8pCiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKAP//Z'
invalid_dimension_photo='data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wAARCAEAAQEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDiqKKK7j8pCiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigD//2Q=='
profilepath='office/members/'+bid+'/profile'
call(B,profilepath,'PUT',{'displayName':'Tampered','photo':photo},account=bid,workspace=a,expected=403)
call(C,profilepath,'PUT',{'displayName':'Tampered','photo':photo},expected=404)
for invalid in ['data:image/svg+xml;base64,PHN2Zz4=', 'data:image/jpeg;base64,AAAA',invalid_dimension_photo]:
    call(A,profilepath,'PUT',{'photo':invalid},expected=400)
saved=call(A,profilepath,'PUT',{'displayName':'QA Danışman','photo':photo})
assert saved['displayName']=='QA Danışman' and saved['photo']==photo
assert call(A,'office/members')['members'][0]['photo']==photo
assert call(A,profilepath,'PUT',{'displayName':'QA Güncel'})['photo']==photo
assert 'photo' not in call(B,'status')['account']['offices'][0]
if os.environ.get('MULKPRO_DATA_DIR'):
    import sqlite3
    with sqlite3.connect(os.environ['MULKPRO_DATA_DIR']+'/crm/crm.sqlite') as db:
        encrypted=db.execute('SELECT photo_blob FROM office_memberships WHERE owner_id=? AND member_id=?',(a,bid)).fetchone()[0]
        assert encrypted and bytes(encrypted)!=base64.b64decode(photo.split(',')[1]) and not bytes(encrypted).startswith(b'\xff\xd8')
assert call(A,profilepath,'PUT',{'photo':None})['photo'] is None
print('PASS manager-only profile, valid JPEG, size/MIME checks, encryption at rest, name-only update, photo deletion')

# Existing unrelated account can join via code, then revoke both employee accounts independently.
pending_reply=call(A,'office/invite','POST',{'email':'other@example.invalid'})
assert pending_reply['role']=='viewer';code=pending_reply['token']
pending_id=call(A,'office/members')['invites'][0]['id']
call(A,'office/invites/'+pending_id+'/role','PUT',{'role':'editor'})
assert call(A,'office/members')['invites'][0]['role']=='editor'
call(A,'office/invites/'+pending_id+'/role','PUT',{'role':'viewer'})
call(B,'office/join','POST',{'token':code},expected=403)
assert call(C,'office/join','POST',{'token':code})['workspaceId']==a
assert call(C,'workspace',account=c,workspace=a)['version']==2
assert call(C,'workspace/version',account=c,workspace=a)['officeRole']=='viewer'
call(C,'workspace','PUT',{'baseVersion':2,'workspace':staff},account=c,workspace=a,expected=403)
call(A,'office/members/'+bid,'DELETE')
for path,method,body in [('workspace','GET',None),('workspace/version','GET',None),('media/'+digest,'GET',None),('media/missing','POST',{'refs':[digest]}),('workspace','PUT',{'baseVersion':2,'workspace':staff})]:call(B,path,method,body,account=bid,workspace=a,expected=403)
assert call(B,'status')['account']['offices']==[]
assert call(B,'workspace')['workspace'] is None
assert call(C,'workspace',account=c,workspace=a)['version']==2
assert call(A,'workspace')['version']==2
code=call(A,'office/invite','POST',{'email':'new@example.invalid'})['token'];pending=call(A,'office/members')['invites'][0]['id'];call(A,'office/invites/'+pending,'DELETE');register(D,'new@example.invalid',code,403)
print('PASS existing account join, independent revocation, no revoked media or writes, canceled invitations')
# A wrong short code may be guessed only five times per email/hour on both entry paths.
target='throttle@example.invalid';short=call(A,'office/invite','POST',{'email':target})['token']
wrong='000000' if short!='000000' else '000001'
for _ in range(5):register(D,target,wrong,403)
register(D,target,short,429)
print('PASS six-digit invitation brute-force rate limit')
