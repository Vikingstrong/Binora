import { ViewerService, viewableGeometry } from './viewer.service.js';
import type { PrismaService } from '../database/prisma.service.js';
const geometry = { version: 1, units: 'm', defaults: { height: 2.8, thickness: 0.2 }, points: [{ id: 'a', x: 0, z: 0 }, { id: 'b', x: 4, z: 0 }], walls: [{ id: 'ab', startPointId: 'a', endPointId: 'b' }] };
describe('Unlimited client 3D', () => {
  let service: ViewerService;
  let active: boolean, published: boolean;
  let data: unknown;
  const forbiddenWrite = () => { throw Error('Legacy access storage must not be used'); };
  beforeEach(() => {
    active = true; published = true; data = geometry;
    const tx = {
      $queryRaw: async () => [],
      user: {findUnique: async () => ({isActive: active, viewBalance: 0}), updateMany: forbiddenWrite},
      apartment: {findFirst: async ({where}: {where: object}) => {
        expect(where).toMatchObject({publicationStatus:'PUBLISHED',floor:{building:{project:{publicationStatus:'PUBLISHED',developer:{publicationStatus:'PUBLISHED'}}}}});
        return published ? {number:'12',floor:{number:5,building:{projectId:'project',floorsCount:12}},floorPlan:{geometry:data,geometryVersion:1}} : null;
      }},
      apartmentViewGrant: {findUnique: forbiddenWrite,upsert: forbiddenWrite},
      viewBalanceEntry: {create: forbiddenWrite},
    };
    service = new ViewerService({$transaction: (work: (tx: unknown) => unknown) => work(tx)} as unknown as PrismaService);
  });
  it('opens repeatedly with zero balance and without grants or ledger writes', async () => {
    for(let i=0;i<5;i++) {
      expect(await service.geometry('user','apartment')).toMatchObject({geometry,setting:{projectId:'project',floorNumber:5,floorsCount:12,elevation:12.6,courtyardVersion:'simple-v1'}});
      expect(await service.unlock('user','apartment',{})).toEqual({apartmentId:'apartment',available:true});
    }
  });
  it('status exposes only availability', async () => {
    expect(await service.status('user','apartment')).toEqual({apartmentId:'apartment',available:true});
  });
  it('rejects unpublished apartments and inactive accounts', async () => {
    published=false;
    await expect(service.geometry('user','apartment')).rejects.toMatchObject({status:404});
    active=false;
    await expect(service.geometry('user','apartment')).rejects.toMatchObject({status:401});
  });
  it('rejects invalid geometry', async () => {
    data={...geometry,walls:[]};
    expect(await service.status('user','apartment')).toMatchObject({available:false});
    await expect(service.geometry('user','apartment')).rejects.toMatchObject({status:409});
    expect(viewableGeometry(geometry,null)).toBeNull();
  });
});
