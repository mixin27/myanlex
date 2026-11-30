import { describe, expect, it } from 'vitest';
import { sniffReceipt } from '../src/common/billing/receipt-file.js';

describe('receipt files', () => {
  it('identifies JPEG, PNG and PDF by their signatures', () => {
    expect(sniffReceipt(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0]))).toBe(
      'image/jpeg',
    );
    expect(
      sniffReceipt(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]),
      ),
    ).toBe('image/png');
    expect(sniffReceipt(Buffer.from('%PDF-1.7\n'))).toBe('application/pdf');
  });

  it('refuses everything else, including truncated signatures', () => {
    for (const data of [
      Buffer.alloc(0),
      Buffer.from([0xff, 0xd8]),
      Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      Buffer.from('GIF89a'),
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
      Buffer.from('<html>%PDF-</html>'),
    ])
      expect(sniffReceipt(data)).toBeNull();
  });
});
