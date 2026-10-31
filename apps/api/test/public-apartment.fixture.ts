import { Prisma } from '../src/generated/prisma/client.js';

export const apartmentId = '66666666-6666-4666-8666-666666666666';
export function publicApartmentFixture() {
  return {
    description: "",
    photos: [],
    id: apartmentId,
    number: '24',
    rooms: 2,
    area: new Prisma.Decimal('64'),
    price: new Prisma.Decimal('120000.50'),
    currency: 'TJS',
    status: 'AVAILABLE',
    developerId: 'internal-company-id',
    publicationStatus: 'PUBLISHED',
    floorPlan: {
      drawingUrl: '/demo/floor-plan.svg',
      geometryVersion: 1,
      geometry: { private: 'private-geometry' },
    },
    floor: {
      number: 5,
      building: {
        name: 'Корпус 1',
        floorsCount: 12,
        project: {
          id: 'project-id',
          name: 'Демо ЖК',
          city: 'Душанбе',
          address: 'Пример',
          developer: {
            id: 'developer-id',
            name: 'Демо-застройщик',
            internalNotes: 'private-notes',
          },
        },
      },
    },
  };
}
