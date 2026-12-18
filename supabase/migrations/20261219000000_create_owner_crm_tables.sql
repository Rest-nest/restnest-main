-- Owner CRM Phase 1 — sales-journey pipeline for acquiring vacation-rental owners.
-- Production Supabase (Postgres dialect). Written now; applying to production
-- requires explicit owner approval (D-018 keeps production on Supabase).
-- Mirrors worker/migrations/0012_owner_crm.sql (staging D1) column for column.
--
-- RLS follows the permissive convention of 20260209000001_create_crm_tables.sql:
-- city scoping for agents is enforced app/Worker-side in Phase 1; the stricter
-- crm_my_cities() security-definer policy is recorded as deferred hardening in
-- DECISIONS.md.

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================
-- CRM AGENTS
-- ============================================

CREATE TABLE IF NOT EXISTS public.crm_agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users (id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  email TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- One row per (agent, city). is_first_call marks the city's first-call owner
-- for new public enquiries; at most one per city.
CREATE TABLE IF NOT EXISTS public.crm_agent_cities (
  agent_id UUID NOT NULL REFERENCES public.crm_agents (id) ON DELETE CASCADE,
  city TEXT NOT NULL CHECK (city IN ('Vancouver', 'Whistler', 'Kelowna', 'Sunshine Coast', 'Other')),
  is_first_call BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (agent_id, city)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_crm_agent_cities_first_call
  ON public.crm_agent_cities (city) WHERE is_first_call;

CREATE INDEX IF NOT EXISTS idx_crm_agent_cities_agent
  ON public.crm_agent_cities (agent_id);

-- ============================================
-- CRM CLIENTS
-- ============================================

CREATE TABLE IF NOT EXISTS public.crm_clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revision INTEGER NOT NULL DEFAULT 1,

  -- Contact
  first_name TEXT NOT NULL,
  last_name TEXT,
  email TEXT,
  phone TEXT,
  address TEXT,
  city TEXT NOT NULL DEFAULT 'Other'
    CHECK (city IN ('Vancouver', 'Whistler', 'Kelowna', 'Sunshine Coast', 'Other')),

  -- Enquiry answers (from the public /owners form or manual entry)
  property_type TEXT,
  bedrooms INTEGER,
  bathrooms REAL,
  current_situation TEXT,
  main_goal TEXT,
  timing TEXT,
  personal_use TEXT,
  licensing_notes TEXT,
  comments TEXT,

  -- Pipeline
  stage TEXT NOT NULL DEFAULT 'new'
    CHECK (stage IN ('new', 'contact', 'review', 'visit', 'proposal', 'signed',
                     'photography', 'website', 'hostaway', 'live')),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'later', 'won', 'closed')),
  workflow_json JSONB NOT NULL DEFAULT '{}',
  routing_status TEXT NOT NULL DEFAULT 'needs_assignment'
    CHECK (routing_status IN ('city_assigned', 'needs_assignment')),
  agent_id UUID REFERENCES public.crm_agents (id) ON DELETE SET NULL,
  created_by UUID REFERENCES auth.users (id) ON DELETE SET NULL,

  -- Proposal state (recorded by the agent; the PDF itself lives outside the CRM)
  proposal_sent BOOLEAN DEFAULT FALSE,
  proposal_status TEXT DEFAULT 'not_requested'
    CHECK (proposal_status IN ('not_requested', 'sent', 'waiting', 'ready')),

  -- Follow-up / closure / signing
  next_action TEXT,
  next_action_due DATE,
  closed_reason TEXT,
  signed_reference TEXT,
  signed_at TIMESTAMPTZ,

  -- Source
  source TEXT DEFAULT 'website',
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  utm_term TEXT,
  utm_content TEXT,

  -- Set when status becomes 'won' (links the owners table; owners rows are
  -- otherwise untouched by this module).
  owner_id UUID REFERENCES public.owners (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_crm_clients_status ON public.crm_clients (status);
CREATE INDEX IF NOT EXISTS idx_crm_clients_stage ON public.crm_clients (stage);
CREATE INDEX IF NOT EXISTS idx_crm_clients_agent ON public.crm_clients (agent_id);
CREATE INDEX IF NOT EXISTS idx_crm_clients_city ON public.crm_clients (city);
CREATE INDEX IF NOT EXISTS idx_crm_clients_due ON public.crm_clients (next_action_due);
CREATE INDEX IF NOT EXISTS idx_crm_clients_updated ON public.crm_clients (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_crm_clients_routing ON public.crm_clients (routing_status)
  WHERE routing_status = 'needs_assignment';

-- ============================================
-- ROW LEVEL SECURITY
-- ============================================

ALTER TABLE public.crm_agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_agent_cities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_clients ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can manage crm_clients"
ON public.crm_clients FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

CREATE POLICY "Authenticated users can manage crm_agents"
ON public.crm_agents FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

CREATE POLICY "Authenticated users can manage crm_agent_cities"
ON public.crm_agent_cities FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- ============================================
-- UPDATED_AT TRIGGERS
-- (update_updated_at_column() already exists from 20260209000001)
-- ============================================

DROP TRIGGER IF EXISTS update_crm_clients_updated_at ON public.crm_clients;
CREATE TRIGGER update_crm_clients_updated_at
  BEFORE UPDATE ON public.crm_clients
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_crm_agents_updated_at ON public.crm_agents;
CREATE TRIGGER update_crm_agents_updated_at
  BEFORE UPDATE ON public.crm_agents
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();