import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { JSDOM } from 'jsdom'
import { episode, series } from './seriesReviewFixtures'
import type { SeriesAsset } from '../src/features/series/types'
import { episodeVideos } from '../src/features/series/episodeVideos'

const workspace = 'plus-ultra'
function asset(id: string, extra: Partial<SeriesAsset> = {}): SeriesAsset {
  return { id, ownerId: 'ep1', ownerType: 'episode', workspaceId: workspace, kind: 'video',
    uri: 'assets/mp-es/' + id + '.mp4', metadata: { referenceRole: 'episode-master', name: id },
    isDerivedThumbnail: false, ...extra }
}

test('episode videos retain the latest cut, named delivery assets and previous exports, without duplicate choices', () => {
  const ep = episode([])
  const project = series(ep)
  ep.latestAssemblyAssetId = 'new'
  ep.thumbnailAssetId = 'thumb'
  ep.assemblyAssetIds = ['first', 'second', 'new']
  ep.delivery = { masters: [{ assetId: 'clean' }, { assetId: 'short' }, { assetId: 'deleted' }] }
  project.assets = {
    first: asset('first', { metadata: {} }), second: asset('second', { metadata: {} }),
    new: asset('new', { uri: 'outputs/final.mp4', metadata: {} }),
    thumb: asset('thumb', { kind: 'image', isDerivedThumbnail: true, uri: 'outputs/preview.jpg', metadata: { assemblyAssetId: 'new' } }),
    clean: asset('clean', { metadata: { referenceRole: 'legacy', name: 'Clean edit' } }),
    short: asset('short'), subtitled: asset('subtitled'),
    reference: asset('reference', { metadata: { referenceRole: 'reference' } }),
  }
  const cuts = episodeVideos(project, ep, workspace)
  assert.deepEqual(cuts.map(cut => cut.asset.id), ['new', 'clean', 'short', 'subtitled', 'second', 'first'])
  assert.deepEqual(cuts.map(cut => cut.poster).filter(Boolean), ['preview.jpg'])
  assert.equal(cuts[0].filename, 'final.mp4')
  project.assets.new.uri = 'my-master-v1.mp4'
  assert.equal(episodeVideos(project, ep, workspace)[0].filename, 'my-master-v1.mp4')
  project.assets.thumb.metadata.assemblyAssetId = 'first'
  assert.equal(episodeVideos(project, ep, workspace)[0].poster, undefined)
})

test('stale or foreign delivery entries never resolve across episodes or workspaces', () => {
  const ep = episode([])
  const project = series(ep)
  project.assets = {
    foreign: asset('foreign', { workspaceId: 'elsewhere' }),
    other: asset('other', { ownerId: 'different' }),
    shot: asset('shot', { ownerType: 'shot' }),
    gif: asset('gif', { kind: 'image' }),
    web: asset('web', { uri: 'https://example.test/a.mp4' }),
    relative: asset('relative', { uri: 'outputs/../elsewhere.mp4' }),
    hidden: asset('hidden', { isDerivedThumbnail: true }),
    alias: asset('different-id'),
  }
  ep.latestAssemblyAssetId = 'foreign'
  ep.assemblyAssetIds = ['missing', 'shot']
  ep.delivery = { masters: Object.keys(project.assets).map(assetId => ({ assetId })) }
  assert.deepEqual(episodeVideos(project, ep, workspace), [])
})

test('an imported master plays without a native assembly, switches, recovers from missing media and downloads locally', async t => {
  const dom = new JSDOM('<!doctype html><html><body /></html>', { url: 'http://localhost/' })
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage,
    HTMLElement: dom.window.HTMLElement, Event: dom.window.Event, CustomEvent: dom.window.CustomEvent })
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator })
  const { render, fireEvent, cleanup } = await import('@testing-library/react')
  const { SeriesSavedAssembly } = await import('../src/features/series/SeriesSavedAssembly')
  t.after(() => { cleanup(); dom.window.close() })
  const ep = episode([])
  ep.delivery = JSON.parse('{"masters":[{"assetId":"full","url":"https://example.test/video.mp4"}]}')
  const project = series(ep)
  project.assets = { full: asset('full', { metadata: { name: 'Full film' } }), clip: asset('clip') }
  const renderCard = () => <SeriesSavedAssembly workspace={workspace} series={project} episode={ep} />
  const view = render(renderCard())
  const player = () => view.container.querySelector('video')!
  const download = () => view.container.querySelector<HTMLAnchorElement>('a[download]')!
  assert.match(player().src, /assets%2Fmp-es%2Ffull\.mp4\?workspace=plus-ultra$/)
  assert.equal(player().src, download().href)
  assert.equal(player().controls, true)
  assert.equal(view.container.innerHTML.includes('example.test'), false)
  fireEvent.error(player())
  assert.ok(view.getByRole('alert'))
  fireEvent.change(view.getByRole('combobox'), { target: { value: 'clip' } })
  assert.equal(view.queryByRole('alert'), null)
  assert.match(player().src, /clip\.mp4\?workspace=plus-ultra$/)
  assert.equal(download().href, player().src)
  const removed = { ...project, assets: { full: project.assets.full } }
  view.rerender(<SeriesSavedAssembly workspace={workspace} series={removed} episode={ep} />)
  assert.match(player().src, /full\.mp4/)
  assert.equal(view.queryByRole('combobox'), null)
  view.rerender(<SeriesSavedAssembly workspace="elsewhere" series={project} episode={ep} />)
  assert.equal(view.container.textContent, '')
})
