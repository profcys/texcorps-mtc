/** multer replacement: the browser dispatcher already turned FormData into req.file / req.body. */
function multer(_opts?: { limits?: { fileSize?: number } }) {
  const limit = _opts?.limits?.fileSize ?? 20 * 1024 * 1024;
  return {
    single: (_field: string) => (req: any, _res: any, next: (e?: unknown) => void) => {
      if (req.file && req.file.size > limit) { const e: any = new Error(`파일이 너무 큽니다 (최대 ${Math.round(limit / 1024 / 1024)}MB).`); e.status = 413; return next(e); }
      next();
    },
  };
}
multer.memoryStorage = () => ({});
export default multer;
