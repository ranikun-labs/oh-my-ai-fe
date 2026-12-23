// 표시기를 쓰지 않고 글을 원문 글자 그대로 보인다.
export function SourceText({ source, reason }: { source: string; reason?: string }) {
  return (
    <div className="dh-body">
      {reason ? <p className="dh-sub">{reason}</p> : null}
      <p>{source}</p>
    </div>
  );
}
