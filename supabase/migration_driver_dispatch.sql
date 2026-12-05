-- 꽃페이 기사 앱(별도 웹앱) + 중앙관제 배차 시스템
--  · 기사: 앱에서 가입(화환 전용 호루 차량만) → 관제 승인 → 콜 보고 '배차 요청' → 관제 승인 → 고객과 시간 약속 → 출발 → 수거 완료
--  · 관제: 기사 가입 승인 / 배차 건별 승인·취소·재배정 / 수거 완료 확인·운임 지급 승인
--  · 기사 운임 = 퀵서비스 기준요금(호루, 수거지→집하장 거리) + 꽃페이 추가금(기본 3만원). 배차 요청 순간 금액 고정.
-- Supabase SQL Editor 에서 한 번 실행하세요. 기존 데이터에는 영향이 없습니다(컬럼·인덱스·설정 추가만).

-- 기사 계정 ---------------------------------------------------------
alter table drivers add column if not exists status text not null default 'approved';   -- pending | approved | rejected | suspended
alter table drivers add column if not exists pin_hash text;                              -- 앱 로그인 비밀번호(scrypt)
alter table drivers add column if not exists sms_opt_in boolean not null default true;   -- 새 콜 문자 수신
alter table drivers add column if not exists vehicle_type text not null default '호루';   -- 화환 전용 호루 차량만 배차
alter table drivers add column if not exists vehicle_photo_path text;                    -- 차량(호루) 사진
alter table drivers add column if not exists region text;                                -- 주 활동 지역
alter table drivers add column if not exists bank_name text;                             -- 운임 지급 계좌
alter table drivers add column if not exists account_holder text;
alter table drivers add column if not exists account_enc text;                           -- 계좌번호 AES-256-GCM 암호문
alter table drivers add column if not exists approved_at timestamptz;
alter table drivers add column if not exists admin_memo text;
create index if not exists idx_drivers_phone_digits on drivers ((regexp_replace(phone, '\D', '', 'g')));

-- 배차·운임 ---------------------------------------------------------
alter table pickup_orders add column if not exists dispatch_state text;        -- requested(관제 승인 대기) | approved
alter table pickup_orders add column if not exists claimed_at timestamptz;     -- 기사가 배차 요청한 시각
alter table pickup_orders add column if not exists approved_at timestamptz;    -- 관제가 배차 승인한 시각
alter table pickup_orders add column if not exists driver_fare int;            -- 배차 요청 순간 고정된 운임(원)
alter table pickup_orders add column if not exists fare_detail jsonb;          -- {km, quick, bonus, override}
alter table pickup_orders add column if not exists fare_override int;          -- 관제가 건별로 정한 운임
alter table pickup_orders add column if not exists completed_at timestamptz;   -- 기사가 수거 완료 처리한 시각
alter table pickup_orders add column if not exists fare_state text not null default 'none'; -- none | pending(완료 확인 대기) | approved(지급 예정) | paid
alter table pickup_orders add column if not exists fare_approved_at timestamptz;
alter table pickup_orders add column if not exists fare_paid_at timestamptz;
create index if not exists idx_pickup_orders_driver on pickup_orders(driver_id);
create index if not exists idx_pickup_orders_dispatch_state on pickup_orders(dispatch_state);
create index if not exists idx_pickup_orders_fare_state on pickup_orders(fare_state);

-- 운임 설정 (관리자 > 설정 > 기사 운임 에서 수정) ----------------------
insert into system_settings (key, value)
values (
  'driver_fare',
  '{"bonus":30000,"roadFactor":1.3,"minKm":5,"withholdingRate":0,
    "depot":{"label":"","address":"","lat":null,"lng":null},
    "fallbackKm":{"seoul":15,"metro":25},
    "horu":{"base":25000,"perKm":1500}}'::jsonb
)
on conflict (key) do nothing;
