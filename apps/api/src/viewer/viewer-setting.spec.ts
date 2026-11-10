import { viewerSetting } from './viewer-setting.js';
it('uses a fixed storey step with a raised first floor', () => {
  expect(viewerSetting('project',1).elevation).toBe(0.6);
  expect(viewerSetting('project',12).elevation).toBe(33.6);
  expect(viewerSetting('project',0).elevation).toBe(-2.4);
});
it('keeps courtyard identity across floors and repeated visits', () => {
  const first = viewerSetting('same-project',1);
  const high = viewerSetting('same-project',20);
  expect(first.projectId).toBe(high.projectId);
  expect(first.courtyardVersion).toBe(high.courtyardVersion);
  expect(viewerSetting('same-project',1)).toEqual(first);
});

it('uses building storey count and never puts the roof below the apartment',()=>{
  expect(viewerSetting('project',3,12).floorsCount).toBe(12);
  expect(viewerSetting('project',7,3).floorsCount).toBe(7);
});
