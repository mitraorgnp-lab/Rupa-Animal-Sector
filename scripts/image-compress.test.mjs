import test from 'node:test'
import assert from 'node:assert/strict'
import {
 COMPLETION_PHOTO_MAX_BYTES,
 COMPLETION_PHOTO_MAX_EDGE,
 COMPLETION_PHOTO_MIN_QUALITY,
 estimateDataUrlBytes,
 formatPhotoSizeKb
} from '../src/lib/imageCompress.ts'

test('completion photo compression defaults balance size and legibility', () => {
 assert.equal(COMPLETION_PHOTO_MAX_BYTES, 110 * 1024)
 assert.equal(COMPLETION_PHOTO_MAX_EDGE, 1024)
 assert.equal(COMPLETION_PHOTO_MIN_QUALITY, 0.44)
})

test('estimateDataUrlBytes calculates exact decoded bytes including base64 padding', () => {
 assert.equal(estimateDataUrlBytes(''), 0)
 assert.equal(estimateDataUrlBytes('data:image/webp;base64,'), 0)
 // "abc" -> "YWJj" (3 bytes)
 assert.equal(estimateDataUrlBytes('data:image/webp;base64,YWJj'), 3)
 // "ab" -> "YWI=" (2 bytes)
 assert.equal(estimateDataUrlBytes('data:image/webp;base64,YWI='), 2)
 // "a" -> "YQ==" (1 byte)
 assert.equal(estimateDataUrlBytes('data:image/webp;base64,YQ=='), 1)
})

test('formatPhotoSizeKb formats rounded KB values with minimum 1 KB', () => {
 assert.equal(formatPhotoSizeKb(0), '1 KB')
 assert.equal(formatPhotoSizeKb(512), '1 KB')
 assert.equal(formatPhotoSizeKb(72 * 1024), '72 KB')
 assert.equal(formatPhotoSizeKb(110 * 1024), '110 KB')
})
