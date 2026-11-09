import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { ViewerService, VIEW_ACCESS_MS } from '../src/viewer/viewer.service.js';
import type { PrismaService } from '../src/database/prisma.service.js';
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith('_test') || process.env.NODE_ENV === 'production') throw Error('Isolated TEST_DATABASE_URL ending in _test required');
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
const client = () => new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
const service = new ViewerService(db as unknown as PrismaService);
const ids = Object.fromEntries(['user','other','company','project','building','floor','plan','a','b'].map(k=>[k,randomUUID()]));
const geometry = { version: 1, units: 'm', defaults: { height: 2.8, thickness: 0.2 }, points: [{ id:'a',x:0,z:0 },{ id:'b',x:4,z:0 }],walls:[{ id:'ab',startPointId:'a',endPointId:'b' }] };
beforeAll(async () => {
  await db.developer.create({data:{id:ids.company,name:'Viewer fixture',publicationStatus:'PUBLISHED'}});
  await db.project.create({data:{id:ids.project,developerId:ids.company,name:'Viewer',city:'Test',address:'Test',publicationStatus:'PUBLISHED'}});
  await db.building.create({data:{id:ids.building,projectId:ids.project,developerId:ids.company,name:'A',floorsCount:1}});
  await db.floor.create({data:{id:ids.floor,buildingId:ids.building,developerId:ids.company,number:1}});
  await db.floorPlan.create({data:{id:ids.plan,developerId:ids.company,name:'Viewer geometry',geometry,geometryVersion:1}});
  await db.apartment.createMany({data:[ids.a,ids.b].map((id,index)=>({id,developerId:ids.company,floorId:ids.floor,floorPlanId:ids.plan,number:String(index+1),rooms:1,area:'40',publicationStatus:'PUBLISHED'}))});
  await db.user.createMany({data:[ids.user,ids.other].map(id=>({id,email:`${id}@viewer.test`,passwordHash:'unused'}))});
});
beforeEach(async () => {
  await db.apartmentFurniture.deleteMany({where:{userId:{in:[ids.user,ids.other]}}});
  await db.apartmentViewGrant.deleteMany({where:{userId:{in:[ids.user,ids.other]}}});
  await db.viewBalanceEntry.deleteMany({where:{userId:{in:[ids.user,ids.other]}}});
  await db.user.update({where:{id:ids.user},data:{viewBalance:3,isActive:true}});
  await db.floorPlan.update({where:{id:ids.plan},data:{geometry,geometryVersion:1,editorRevision:0}});
  await db.apartment.updateMany({where:{id:{in:[ids.a,ids.b]}},data:{publicationStatus:'PUBLISHED'}});
  await db.project.update({where:{id:ids.project},data:{publicationStatus:'PUBLISHED'}});
  await db.developer.update({where:{id:ids.company},data:{publicationStatus:'PUBLISHED'}});
});
afterAll(async () => {
  await db.user.deleteMany({where:{id:{in:[ids.user,ids.other]}}});
  await db.apartment.deleteMany({where:{id:{in:[ids.a,ids.b]}}});
  await db.floorPlan.delete({where:{id:ids.plan}});await db.floor.delete({where:{id:ids.floor}});await db.building.delete({where:{id:ids.building}});await db.project.delete({where:{id:ids.project}});await db.developer.delete({where:{id:ids.company}});await db.$disconnect();
});
it('does not write on GET, saves one grant/debit and persists across API connections',async()=>{
  await service.status(ids.user,ids.a);expect(await db.viewBalanceEntry.count({where:{userId:ids.user}})).toBe(0);
  const before=Date.now();const access=await service.unlock(ids.user,ids.a,{});
  expect(Date.parse(access.expiresAt)-before).toBeGreaterThanOrEqual(VIEW_ACCESS_MS-10);
  expect(Date.parse(access.expiresAt)-Date.now()).toBeLessThanOrEqual(VIEW_ACCESS_MS);
  const another=client();try{expect((await new ViewerService(another as unknown as PrismaService).geometry(ids.user,ids.a)).geometry).toEqual(geometry);}finally{await another.$disconnect();}
  expect(await db.viewBalanceEntry.count({where:{userId:ids.user}})).toBe(1);
});
it('parallel unlocks of the same apartment cost one view',async()=>{
  const requests=await Promise.all(Array.from({length:10},()=>service.unlock(ids.user,ids.a,{})));
  expect(new Set(requests.map(r=>r.expiresAt)).size).toBe(1);
  expect((await db.user.findUniqueOrThrow({where:{id:ids.user}})).viewBalance).toBe(2);
  expect(await db.apartmentViewGrant.count({where:{userId:ids.user}})).toBe(1);
  expect(await db.viewBalanceEntry.count({where:{userId:ids.user}})).toBe(1);
});
it('parallel different apartments cannot overspend the last view',async()=>{
  await db.user.update({where:{id:ids.user},data:{viewBalance:1}});
  const result=await Promise.allSettled([service.unlock(ids.user,ids.a,{}),service.unlock(ids.user,ids.b,{})]);
  expect(result.filter(r=>r.status==='fulfilled')).toHaveLength(1);
  expect((await db.user.findUniqueOrThrow({where:{id:ids.user}})).viewBalance).toBe(0);
  expect(await db.viewBalanceEntry.count({where:{userId:ids.user}})).toBe(1);
});
it('active access is free at zero balance; another user cannot borrow it',async()=>{
  const first=await service.unlock(ids.user,ids.a,{});await db.user.update({where:{id:ids.user},data:{viewBalance:0}});
  expect((await service.unlock(ids.user,ids.a,{})).expiresAt).toBe(first.expiresAt);
  await expect(service.geometry(ids.other,ids.a)).rejects.toMatchObject({status:403});
  await expect(service.geometry(ids.user,ids.a)).resolves.toHaveProperty('geometry');
});
it('expired access requires a new explicit debit and GET never renews it',async()=>{
  await service.unlock(ids.user,ids.a,{});
  await db.apartmentViewGrant.update({where:{userId_apartmentId:{userId:ids.user,apartmentId:ids.a}},data:{expiresAt:new Date(0)}});
  await expect(service.geometry(ids.user,ids.a)).rejects.toMatchObject({status:403});
  expect((await service.status(ids.user,ids.a)).active).toBe(false);
  expect((await db.user.findUniqueOrThrow({where:{id:ids.user}})).viewBalance).toBe(2);
  expect((await service.unlock(ids.user,ids.a,{})).balance).toBe(1);
});
it('drafts on any publication level and invalid geometry never debit',async()=>{
  for(const level of ['apartment','project','developer'] as const){
    if(level==='apartment')await db.apartment.update({where:{id:ids.a},data:{publicationStatus:'DRAFT'}});
    if(level==='project')await db.project.update({where:{id:ids.project},data:{publicationStatus:'DRAFT'}});
    if(level==='developer')await db.developer.update({where:{id:ids.company},data:{publicationStatus:'DRAFT'}});
    await expect(service.unlock(ids.user,ids.a,{})).rejects.toMatchObject({status:404});
    await db.apartment.update({where:{id:ids.a},data:{publicationStatus:'PUBLISHED'}});await db.project.update({where:{id:ids.project},data:{publicationStatus:'PUBLISHED'}});await db.developer.update({where:{id:ids.company},data:{publicationStatus:'PUBLISHED'}});
  }
  await db.floorPlan.update({where:{id:ids.plan},data:{geometry:{...geometry,walls:[]}}});
  await expect(service.unlock(ids.user,ids.a,{})).rejects.toMatchObject({status:409});
  expect((await db.user.findUniqueOrThrow({where:{id:ids.user}})).viewBalance).toBe(3);
  expect(await db.viewBalanceEntry.count({where:{userId:ids.user}})).toBe(0);
});
it('journal failure rolls back the grant and debit in PostgreSQL',async()=>{
  const actual=client();
  const wrapped={ $transaction: (work: (tx: unknown)=>Promise<unknown>) => actual.$transaction(tx=>work(new Proxy(tx,{get(target,key){if(key==='viewBalanceEntry')return {create:()=>{throw Error('Injected journal failure')}};return Reflect.get(target,key);}}))) };
  try{await expect(new ViewerService(wrapped as unknown as PrismaService).unlock(ids.user,ids.a,{})).rejects.toThrow('Injected journal failure');}finally{await actual.$disconnect();}
  expect((await db.user.findUniqueOrThrow({where:{id:ids.user}})).viewBalance).toBe(3);
  expect(await db.apartmentViewGrant.count({where:{userId:ids.user}})).toBe(0);
});

const furnitureItem={id:'bed',model:'bed-double',x:2,z:2,width:1.6,length:2,yaw:0};
async function furnished() {
  const source={...geometry,floor:{outline:[{x:0,z:0},{x:4,z:0},{x:4,z:4},{x:0,z:4}]},furniture:[furnitureItem]};
  await db.floorPlan.update({where:{id:ids.plan},data:{geometry:source,editorRevision:3}});
  await service.unlock(ids.user,ids.a,{});
  return source;
}
const furnitureBody=(revision=0,items=[furnitureItem],sourceRevision=3)=>({revision,sourcePlanId:ids.plan,sourceRevision,furniture:items});
it('private furniture persists across connections, stays isolated by user/apartment, and does not mutate the source',async()=>{
  const source=await furnished();
  expect(await service.furniture(ids.user,ids.a)).toMatchObject({revision:0,personal:false,furniture:[furnitureItem]});
  expect(await db.apartmentFurniture.count({where:{userId:ids.user}})).toBe(0);
  const moved={...furnitureItem,x:2.5};
  expect(await service.furniture(ids.user,ids.a,furnitureBody(0,[moved]))).toMatchObject({revision:1,personal:true,furniture:[moved]});
  const separate=client();try{expect(await new ViewerService(separate as unknown as PrismaService).furniture(ids.user,ids.a)).toMatchObject({revision:1,furniture:[moved]});}finally{await separate.$disconnect();}
  await service.unlock(ids.other,ids.a,{});await service.unlock(ids.user,ids.b,{});
  expect(await service.furniture(ids.other,ids.a)).toMatchObject({revision:0,personal:false,furniture:[furnitureItem]});
  expect(await service.furniture(ids.user,ids.b)).toMatchObject({revision:0,personal:false,furniture:[furnitureItem]});
  expect((await db.floorPlan.findUniqueOrThrow({where:{id:ids.plan}})).geometry).toEqual(source);
  expect(await db.viewBalanceEntry.count({where:{userId:ids.user}})).toBe(2);
});
it('private furniture CAS rejects stale/concurrent changes and identical PUT is a no-op',async()=>{
  await furnished();await service.furniture(ids.user,ids.a,furnitureBody());
  await service.furniture(ids.user,ids.a,furnitureBody(1));
  expect((await service.furniture(ids.user,ids.a)).revision).toBe(1);
  const results=await Promise.allSettled([service.furniture(ids.user,ids.a,furnitureBody(1,[{...furnitureItem,x:2.1}])),service.furniture(ids.user,ids.a,furnitureBody(1,[{...furnitureItem,x:2.2}]))]);
  expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);
  expect((await service.furniture(ids.user,ids.a)).revision).toBe(2);
});
it('source changes preserve personal furniture with review and reject saves against the old source',async()=>{
  await furnished();await service.furniture(ids.user,ids.a,furnitureBody());
  await db.floorPlan.update({where:{id:ids.plan},data:{editorRevision:4,geometry:{...geometry,floor:{outline:[{x:0,z:0},{x:1,z:0},{x:1,z:1},{x:0,z:1}]}}}});
  expect(await service.furniture(ids.user,ids.a)).toMatchObject({sourceChanged:true,sourceRevision:4,furniture:[{...furnitureItem,review:true}]});
  await expect(service.furniture(ids.user,ids.a,furnitureBody(1))).rejects.toMatchObject({status:409});
  expect(await service.furniture(ids.user,ids.a,furnitureBody(1,[],4))).toMatchObject({revision:2,sourceChanged:false,furniture:[]});
});
it('invalid personal furniture and injected identities are rejected before persistence',async()=>{
  await furnished();
  for(const input of [{...furnitureBody(),userId:ids.other},furnitureBody(0,[{...furnitureItem,model:'external'}]),furnitureBody(0,[{...furnitureItem,x:0}]),furnitureBody(0,[{...furnitureItem,width:0}])])
    await expect(service.furniture(ids.user,ids.a,input)).rejects.toMatchObject({status:400});
  expect(await db.apartmentFurniture.count({where:{userId:ids.user}})).toBe(0);
  await expect(service.furniture(ids.other,ids.a)).rejects.toMatchObject({status:403});
  await db.apartmentViewGrant.update({where:{userId_apartmentId:{userId:ids.user,apartmentId:ids.a}},data:{expiresAt:new Date(0)}});
  await expect(service.furniture(ids.user,ids.a,furnitureBody())).rejects.toMatchObject({status:403});
});
