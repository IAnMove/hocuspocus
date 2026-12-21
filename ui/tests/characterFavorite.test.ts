import assert from 'node:assert/strict'
import test from 'node:test'
import { characterKitStillSource, createCharacterKit, type CharacterKit } from '../src/lib/characterKit'
import { characterKitFavorite } from '../src/lib/characterFavorite'

const asset = (id: string, source: string) => ({ id, name: id, source, kind: 'image' as const, alphaStatus: 'transparent' as const, reviewState: 'approved' as const })

function kit(favoritePicture?: string): CharacterKit {
  return { ...createCharacterKit('Vera'), favoritePicture, base: asset('base', 'vera-base.png'),
    identityReference: asset('id', '/api/v1/file/vera-id.png?workspace=serie'),
    poses: { wave: asset('wave', 'vera%20wave.png') }, portraitPhotos: ['/api/v1/uploads/' + 'd'.repeat(32) + '.png'] }
}

test('the favorite is the still automatic tasks take, unless it is the base drawing or no longer one of the pictures', () => {
  assert.equal(characterKitStillSource(kit()), '/api/v1/file/vera-id.png?workspace=serie')
  const photo = '/api/v1/uploads/' + 'd'.repeat(32) + '.png'
  assert.equal(characterKitStillSource(kit(photo)), photo)
  // A bare kit source belongs to the workspace the favorite's URL names, however the name is escaped.
  const pose = '/api/v1/file/vera%2520wave.png?workspace=serie'
  assert.deepEqual(characterKitFavorite(kit(pose)), { source: pose, isBase: false })
  assert.deepEqual(characterKitFavorite(kit('/api/v1/file/vera-base.png?workspace=serie')), { source: '/api/v1/file/vera-base.png?workspace=serie', isBase: true })
  assert.equal(characterKitStillSource(kit('/api/v1/file/vera-base.png?workspace=serie')), '/api/v1/file/vera-id.png?workspace=serie')
  assert.equal(characterKitFavorite(kit('/api/v1/file/gone.png?workspace=serie')), undefined)
  assert.equal(characterKitFavorite(kit('/api/v1/file/vera-id.png?workspace=other')), undefined)
})
