import { expect, it } from 'vitest';
import { mergeTitle } from './titleUpdates';
const chat = {
  id: 'chat',
  title: 'My chosen name',
  titleStatus: 'manual',
  titleRevision: 2,
  model: 'model',
  pinned: true,
  updatedAt: 20,
};
it('late generated metadata cannot overwrite a newer manual rename', () => {
  expect(
    mergeTitle(chat, {
      ...chat,
      title: 'Old generated name',
      titleStatus: 'generated',
      titleRevision: 1,
    }),
  ).toBe(chat);
});
it('title updates leave pinning and ordering owned by the conversation state', () => {
  expect(
    mergeTitle(chat, {
      ...chat,
      title: 'Renamed on another device',
      titleRevision: 3,
      pinned: false,
      updatedAt: 10,
    }),
  ).toEqual({ ...chat, title: 'Renamed on another device', titleRevision: 3 });
});
