ALTER TABLE public.chatbot_messages
  ADD COLUMN IF NOT EXISTS recipient_read boolean NOT NULL DEFAULT false;
