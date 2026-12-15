-- ============================================================================
-- 2026-12-15: Bình luận & Tag @ nhân sự theo từng khâu Lệnh cắt +
-- đồng bộ Realtime cho Chuông thông báo & Web Push trên điện thoại.
-- ============================================================================

BEGIN;

-- 1. Bảng bình luận theo lệnh cắt & khâu sản xuất
CREATE TABLE IF NOT EXISTS public.lenh_cat_comments (
  id text PRIMARY KEY,
  lenh_cat_id text NOT NULL,
  stage text NOT NULL DEFAULT 'lenh-cat',
  author_id text NOT NULL DEFAULT '',
  author_name text NOT NULL DEFAULT '',
  author_email text NOT NULL DEFAULT '',
  content text NOT NULL DEFAULT '',
  mentions jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lenh_cat_comments_order_created
  ON public.lenh_cat_comments (lenh_cat_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lenh_cat_comments_created
  ON public.lenh_cat_comments (created_at DESC);

ALTER TABLE public.lenh_cat_comments ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.lenh_cat_comments TO anon, authenticated;

DROP POLICY IF EXISTS lenh_cat_comments_select ON public.lenh_cat_comments;
CREATE POLICY lenh_cat_comments_select
  ON public.lenh_cat_comments
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS lenh_cat_comments_insert ON public.lenh_cat_comments;
CREATE POLICY lenh_cat_comments_insert
  ON public.lenh_cat_comments
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS lenh_cat_comments_delete ON public.lenh_cat_comments;
CREATE POLICY lenh_cat_comments_delete
  ON public.lenh_cat_comments
  FOR DELETE
  TO authenticated
  USING (
    author_id = auth.uid()::text
    OR EXISTS (
      SELECT 1
      FROM public.users u
      WHERE u.id::text = auth.uid()::text
        AND u.role = 'admin'
        AND COALESCE(u."isActive", true) = true
    )
  );

ALTER TABLE public.lenh_cat_comments REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'lenh_cat_comments'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.lenh_cat_comments;
  END IF;
END
$$;

-- 2. Mở rộng bảng public.notifications (nếu đã có) để nhận @mention theo từng nhân sự
CREATE TABLE IF NOT EXISTS public.notifications (
  id text PRIMARY KEY,
  user_id text,
  type text NOT NULL DEFAULT 'mention',
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  link text,
  data jsonb DEFAULT '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS recipient_email text,
  ADD COLUMN IF NOT EXISTS recipient_ma_nv text,
  ADD COLUMN IF NOT EXISTS sender_name text,
  ADD COLUMN IF NOT EXISTS sender_email text,
  ADD COLUMN IF NOT EXISTS lenh_cat_id text,
  ADD COLUMN IF NOT EXISTS stage text,
  ADD COLUMN IF NOT EXISTS comment_id text;

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_email
  ON public.notifications (lower(recipient_email), created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_manv
  ON public.notifications (upper(recipient_ma_nv), created_at DESC);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.notifications TO anon, authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'notifications' AND cmd = 'SELECT'
  ) THEN
    CREATE POLICY notifications_select_authenticated
      ON public.notifications
      FOR SELECT
      TO anon, authenticated
      USING (true);
  END IF;
END
$$;

ALTER TABLE public.notifications REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END
$$;

-- 3. Mở rộng bảng public.push_subscriptions để gắn thiết bị điện thoại với đúng user_id / email / mã NV
ALTER TABLE public.push_subscriptions
  ADD COLUMN IF NOT EXISTS user_id text,
  ADD COLUMN IF NOT EXISTS user_email text,
  ADD COLUMN IF NOT EXISTS ma_nv text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_push_subs_user_id ON public.push_subscriptions (user_id);
CREATE INDEX IF NOT EXISTS idx_push_subs_user_email ON public.push_subscriptions (lower(user_email));
CREATE INDEX IF NOT EXISTS idx_push_subs_ma_nv ON public.push_subscriptions (upper(ma_nv));

COMMIT;
