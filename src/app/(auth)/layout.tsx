export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-emerald-50 via-white to-slate-100 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <div className="text-3xl font-bold tracking-tight text-emerald-700">
            Lekka <span className="text-2xl font-medium text-emerald-600/70">ಲೆಕ್ಕ</span>
          </div>
          <p className="mt-1 text-sm text-slate-500">Lekka sari. Stock, billing and dues for distributors.</p>
        </div>
        {children}
      </div>
    </div>
  );
}
