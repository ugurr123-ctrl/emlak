type Author={id:string;email:string;name?:string};
type RecordLike={id:string;[key:string]:unknown};
const keys=['createdByAccountId','createdByEmail','createdByName'] as const;
/** Treat only the authenticated account as the first office inserter. Legacy records
 * have no attributable actor and cannot be retrospectively assigned by the client. */
export function assignPropertyAuthors(incoming:RecordLike[],prior:RecordLike[],actor:Author){
  const originals=new Map(prior.map(p=>[p.id,p]));
  const changes:RecordLike[]=[];
  for(const property of incoming){
    const old=originals.get(property.id);const authoritative:RecordLike={id:property.id};
    if(old){for(const key of keys){if(typeof old[key]==='string'&&old[key])authoritative[key]=old[key];}}
    else {authoritative.createdByAccountId=actor.id;authoritative.createdByEmail=actor.email;if(actor.name)authoritative.createdByName=actor.name;}
    const changed=keys.some(key=>property[key]!==authoritative[key]);
    if(changed){for(const key of keys){delete property[key];if(authoritative[key])property[key]=authoritative[key];}changes.push(authoritative);}
  }
  return changes;
}
