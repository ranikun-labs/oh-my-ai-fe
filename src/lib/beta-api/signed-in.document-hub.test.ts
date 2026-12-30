// RPL-446: 문서 허브 스위치가 켜진 빌드에서만 문서 허브 경로를 자동 복원 대상으로 본다.
describe('문서 허브 경로의 복원 대상 판정', () => {
  afterEach(() => {
    vi.doUnmock('@/constants/document-hub-open');
    vi.resetModules();
  });

  it('스위치가 켜지면 허브 경로에서 복원하고, 꺼지면 복원하지 않는다', async () => {
    vi.resetModules();
    vi.doMock('@/constants/document-hub-open', () => ({ DOCUMENT_HUB_OPEN: true }));
    const on = await import('@/lib/beta-api/signed-in');
    expect(on.restoresOn('/documents')).toBe(true);
    expect(on.restoresOn('/documents/doc-1')).toBe(true);
    expect(on.restoresOn('/documents/doc-1/edit')).toBe(true);
    // 경로 이름이 비슷해도 허브가 아니다.
    expect(on.restoresOn('/documents-archive')).toBe(false);
    expect(on.restoresOn('/beta/signup')).toBe(false);

    vi.resetModules();
    vi.doMock('@/constants/document-hub-open', () => ({ DOCUMENT_HUB_OPEN: false }));
    const off = await import('@/lib/beta-api/signed-in');
    expect(off.restoresOn('/documents')).toBe(false);
    expect(off.restoresOn('/documents/doc-1')).toBe(false);
    // 꺼진 빌드에서도 공개 허용 화면은 그대로다.
    expect(off.restoresOn('/guide')).toBe(true);
  });
});
