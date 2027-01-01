import { expect, it } from 'vitest';
import { create } from 'qrcode';
import decode from 'jsqr';
import { pairingData, readPairingCode, codeFormat } from './polling';

it('recupera por QR o mesmo código da entrada manual e ignora outros formatos', () => {
  const code = codeFormat('av3t 8qkj');
  const { modules } = create(pairingData(code), { errorCorrectionLevel: 'M' });
  const scale = 8;
  const side = (modules.size + 6) * scale;
  const frame = new Uint8ClampedArray(4 * side * side).fill(255);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const row = Math.floor(y / scale) - 3,
        col = Math.floor(x / scale) - 3;
      if (row < 0 || col < 0 || row >= modules.size || col >= modules.size || !modules.get(row, col))
        continue;
      const start = 4 * (y * side + x);
      frame.fill(0, start, start + 3);
    }
  }
  const result = decode(frame, side, side, { inversionAttempts: 'dontInvert' });
  expect(readPairingCode(result?.data ?? '')).toBe('AV3T8QKJ');
  expect(readPairingCode('https://example.test/' + code)).toBeUndefined();
  expect(readPairingCode(pairingData(code) + 'X')).toBeUndefined();
});
