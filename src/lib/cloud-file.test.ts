import { describe, expect, it } from 'vitest';
import { CLOUD_FILE_FORMAT, parseCloudFile, cloudFileName } from './cloud-file';
import { safeCallbackPath } from './next-path';
import { toFlowChunks, validateFlow } from './flow';

const sample = () => ({
  format: CLOUD_FILE_FORMAT,
  version: 1,
  cloud: { title: 'QA Cloud', rights: 'own' },
  elements: [{ kind: 'plot', title: 'A beat', text: 'A turning point.', metadata: { tags: ['one'], source_quote: 'A turning point.' } }],
});

describe('Cloud file validation and safe navigation', () => {
  it('accepts supported file version and keeps evidence/tags', () => {
    expect(parseCloudFile(sample())).toMatchObject({ file: sample() });
    expect(cloudFileName('Café QA')).toBe('cafe-qa.cloud.json');
  });
  it.each([0, 1.5, 2, Infinity, NaN])('rejects unsupported or invalid version %s', version => {
    expect(parseCloudFile({ ...sample(), version })).toHaveProperty('error');
  });
  it('does not silently drop malformed or oversized text', () => {
    expect(parseCloudFile({ ...sample(), elements: [{ ...sample().elements[0], text: 44 }] })).toHaveProperty('error');
    expect(parseCloudFile({ ...sample(), elements: [{ ...sample().elements[0], text: 'x'.repeat(20_001) }] })).toHaveProperty('error');
  });
  it('rejects invalid rights value', () => {
    expect(parseCloudFile({ ...sample(), cloud: { title: 'QA', rights: 'something' } })).toHaveProperty('error');
  });
  it.each(['//outside.example', '/\\outside.example', '/\n/outside.example', 'https://outside.example', 'javascript:alert(1)'])('rejects unsafe callback %s', callback => {
    expect(safeCallbackPath(callback)).toBe('/');
  });
  it('preserves an internal link and query string', () => {
    expect(safeCallbackPath('/workspace/visual?upload=1')).toBe('/workspace/visual?upload=1');
  });
  it('blocks an unverified AI L2 quote from publication', () => {
    const chunks = toFlowChunks([{ id:'c', layer:2, text:'Claim', source_quote:'Invented quote', quote_unverified:true }], ()=>'id');
    expect(validateFlow('Example', chunks, { rights: 'own' })).toEqual([expect.objectContaining({ chunkId:'c' })]);
  });
  it('rejects a malformed chunk rather than throwing', () => {
    expect(toFlowChunks([{ id:'c', layer:2, text:9 }], ()=>'id')).toEqual([]);
  });
});
