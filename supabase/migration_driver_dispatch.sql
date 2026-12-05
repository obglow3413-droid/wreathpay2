-- 기사 배차(콜) 시스템: 대리운전처럼 새 접수가 모든 기사에게 뜨고, 먼저 '배차 잡기'한 기사에게 배정된다.
-- 기사 운임 = 퀵서비스 기준요금(차종 × 거리) + 꽃페이 추가금(기본 3만원). 잡는 순간 금액을 고정한다.
-- Supabase SQL Editor 에서 한 번 실행하세요. 기존 데이터에는 영향이 없습니다.

alter table drivers add column if not exists sms_opt_in boolean not null default true;

alter table pickup_orders add column if not exists claimed_at timestamptz;      -- 기사가 배차 잡은 시각
alter table pickup_orders add column if not exists driver_fare int;             -- 잡는 순간 고정된 기사 운임(원)
alter table pickup_orders add column if not exists fare_detail jsonb;           -- 운임 계산 근거 {vehicle, km, quick, bonus}
alter table pickup_orders add column if not exists fare_override int;           -- 관리자가 직접 정한 운임(있으면 계산값 대신 사용)

create index if not exists idx_pickup_orders_driver on pickup_orders(driver_id);

insert into system_settings (key, value)
values (
  'driver_fare',
  '{
    "bonus": 30000,
    "roadFactor": 1.3,
    "minKm": 5,
    "depot": {"label": "", "address": "", "lat": null, "lng": null},
    "fallbackKm": {"seoul": 15, "metro": 25},
    "vehicles": {
      "damas": {"label": "다마스", "base": 15000, "perKm": 1350},
      "labo":  {"label": "라보",   "base": 20000, "perKm": 1400},
      "ton1":  {"label": "1톤",    "base": 27000, "perKm": 1550}
    },
    "vehicleByQty": {"1-4": "damas", "5-9": "damas", "10-29": "labo", "30-49": "ton1", "50+": "ton1"}
  }'::jsonb
)
on conflict (key) do nothing;
