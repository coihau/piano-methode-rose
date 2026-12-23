import { href } from '../router.ts';

export function NotFound() {
  return (
    <main className="page narrow">
      <h1 className="page-title">Không có trang này</h1>
      <p className="lede">Đường dẫn không đúng hoặc bài chưa có trong app.</p>
      <a className="btn primary" href={href.levels()}>
        Về trang chọn trình độ
      </a>
    </main>
  );
}
