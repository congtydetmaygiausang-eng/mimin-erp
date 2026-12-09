-- Enable Supabase Realtime and REPLICA IDENTITY FULL for san_pham and kho_thanh_pham
-- Ensures inserts, updates, and deletes broadcast full row identity across all logged-in computers.

ALTER TABLE IF EXISTS public.san_pham REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS public.kho_thanh_pham REPLICA IDENTITY FULL;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.san_pham TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.kho_thanh_pham TO anon, authenticated, service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'san_pham'
    ) AND NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'san_pham'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.san_pham;
    END IF;

    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'kho_thanh_pham'
    ) AND NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'kho_thanh_pham'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.kho_thanh_pham;
    END IF;
  END IF;
END $$;
