ALTER TABLE public.chatbot_messages
  ADD COLUMN IF NOT EXISTS recipient_delivered boolean NOT NULL DEFAULT false;
