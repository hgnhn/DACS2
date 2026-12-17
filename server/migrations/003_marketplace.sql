CREATE TABLE regions(code text PRIMARY KEY, name text NOT NULL);
INSERT INTO regions VALUES ('north','Miền Bắc'),('central','Miền Trung'),('south','Miền Nam');
ALTER TABLE cities ADD COLUMN region text REFERENCES regions, ADD COLUMN gov_code text UNIQUE;
WITH places(code,gov_code,region,vi) AS (VALUES
 ('HN','01','north','Hà Nội'),('04','04','north','Cao Bằng'),('08','08','north','Tuyên Quang'),
 ('11','11','north','Điện Biên'),('12','12','north','Lai Châu'),('14','14','north','Sơn La'),
 ('15','15','north','Lào Cai'),('19','19','north','Thái Nguyên'),('20','20','north','Lạng Sơn'),
 ('22','22','north','Quảng Ninh'),('24','24','north','Bắc Ninh'),('25','25','north','Phú Thọ'),
 ('31','31','north','Hải Phòng'),('33','33','north','Hưng Yên'),('37','37','north','Ninh Bình'),
 ('38','38','central','Thanh Hóa'),('40','40','central','Nghệ An'),('42','42','central','Hà Tĩnh'),
 ('44','44','central','Quảng Trị'),('46','46','central','Huế'),('DN','48','central','Đà Nẵng'),
 ('51','51','central','Quảng Ngãi'),('52','52','central','Gia Lai'),('56','56','central','Khánh Hòa'),
 ('66','66','central','Đắk Lắk'),('68','68','central','Lâm Đồng'),('75','75','south','Đồng Nai'),
 ('HCM','79','south','TP. Hồ Chí Minh'),('80','80','south','Tây Ninh'),('82','82','south','Đồng Tháp'),
 ('86','86','south','Vĩnh Long'),('91','91','south','An Giang'),('92','92','south','Cần Thơ'),('96','96','south','Cà Mau'))
INSERT INTO cities(code,gov_code,region,name_vi,name_en)
SELECT code,gov_code,region,vi,CASE code WHEN 'HN' THEN 'Hanoi' WHEN 'DN' THEN 'Da Nang' WHEN 'HCM' THEN 'Ho Chi Minh City' ELSE unaccent(vi) END FROM places
ON CONFLICT(code) DO UPDATE SET gov_code=excluded.gov_code,region=excluded.region;
INSERT INTO job_categories(code,name_vi,name_en) VALUES ('general','Lao động phổ thông','General labour') ON CONFLICT DO NOTHING;
ALTER TABLE users ADD COLUMN verified_at timestamptz;
ALTER TABLE companies ADD COLUMN city_id uuid REFERENCES cities, ADD COLUMN registration text DEFAULT '',
 ADD COLUMN verification text DEFAULT 'none' NOT NULL CHECK (verification IN ('none','pending','verified','rejected','suspended'));
CREATE TABLE verification_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid REFERENCES users NOT NULL, digest text NOT NULL, attempts int NOT NULL DEFAULT 0, created_at timestamptz DEFAULT now(),used boolean DEFAULT false);
CREATE INDEX verification_time ON verification_requests(user_id,created_at DESC);
CREATE TABLE admin_assignments(user_id uuid PRIMARY KEY REFERENCES users, level text NOT NULL,region text REFERENCES regions,city_id uuid REFERENCES cities,appointed_by uuid REFERENCES users, created_at timestamptz DEFAULT now(),
 CHECK((level='root' AND city_id IS NULL AND region IS NULL) OR (level='region' AND region IS NOT NULL AND city_id IS NULL) OR (level='city' AND city_id IS NOT NULL AND region IS NULL)));
CREATE TABLE moderation_cases(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),kind text NOT NULL CHECK(kind IN ('job','talent','invitation','company','account')),target_id uuid NOT NULL, city_id uuid REFERENCES cities,level text NOT NULL DEFAULT 'city',assigned_to uuid REFERENCES users, decision text,created_at timestamptz DEFAULT now(),closed_at timestamptz);
CREATE UNIQUE INDEX one_open_case ON moderation_cases(kind,target_id) WHERE decision IS NULL;
CREATE TABLE moderation_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),case_id uuid REFERENCES moderation_cases NOT NULL,actor_id uuid REFERENCES users,action text NOT NULL,note text DEFAULT '',created_at timestamptz DEFAULT now());
ALTER TABLE job_reports ADD COLUMN case_id uuid REFERENCES moderation_cases;
CREATE TABLE appeals(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), case_id uuid UNIQUE REFERENCES moderation_cases, author uuid REFERENCES users, reason text,created_at timestamptz DEFAULT now());
ALTER TABLE candidate_profiles ADD COLUMN preferences jsonb NOT NULL DEFAULT '{}', ADD COLUMN recommendations boolean NOT NULL DEFAULT false;
ALTER TABLE cvs ADD COLUMN generated boolean DEFAULT false, ADD COLUMN content bytea, ADD COLUMN fingerprint text;
CREATE UNIQUE INDEX generated_version ON cvs(user_id,fingerprint) WHERE generated;
CREATE TABLE certificates(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES users,name text NOT NULL,issuer text,issued date,expires date,serial text,status text NOT NULL DEFAULT 'submitted',mime text NOT NULL,content bytea NOT NULL,created_at timestamptz DEFAULT now(),CHECK(expires>=issued));
CREATE TABLE talent_listings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid UNIQUE REFERENCES users NOT NULL,city_id uuid REFERENCES cities NOT NULL, status text NOT NULL CHECK(status IN ('draft','active','paused','expired','filled','hidden')),expires_at timestamptz,updated_at timestamptz DEFAULT now());
CREATE TABLE blocked_companies(user_id uuid REFERENCES users,company_id uuid REFERENCES companies,PRIMARY KEY(user_id,company_id));
CREATE TABLE invitations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),listing_id uuid NOT NULL REFERENCES talent_listings,job_id uuid NOT NULL REFERENCES jobs,status text DEFAULT 'pending' NOT NULL CHECK(status IN ('pending','accepted','declined','expired')),created_at timestamptz DEFAULT now(),expires_at timestamptz NOT NULL,UNIQUE(listing_id,job_id));
ALTER TABLE applications ADD COLUMN invitation_id uuid UNIQUE REFERENCES invitations,ADD COLUMN certificate_ids uuid[] NOT NULL DEFAULT '{}',ADD COLUMN purged_at timestamptz, ALTER COLUMN cv_id DROP NOT NULL;
CREATE TABLE notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES users,kind text NOT NULL,ref uuid, dedup text,read_at timestamptz,created_at timestamptz DEFAULT now(), UNIQUE(user_id,dedup));
CREATE INDEX notification_time ON notifications(user_id,created_at DESC);
CREATE TABLE pricing_plans(code text PRIMARY KEY,price integer NOT NULL CHECK(price>0),days int NOT NULL CHECK(days>0));
INSERT INTO pricing_plans VALUES ('basic',49000,15),('standard',89000,30),('featured',149000,30);
CREATE TABLE payment_orders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),job_id uuid NOT NULL REFERENCES jobs,plan text REFERENCES pricing_plans,amount int NOT NULL,days int NOT NULL,job_version timestamptz NOT NULL,status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid','failed','refunded')),created_at timestamptz DEFAULT now(),paid_at timestamptz);
CREATE UNIQUE INDEX payment_active ON payment_orders(job_id) WHERE status IN ('pending','paid');
CREATE TABLE payment_transactions(reference text PRIMARY KEY,order_id uuid NOT NULL REFERENCES payment_orders,amount int NOT NULL,created_at timestamptz DEFAULT now());
ALTER TABLE jobs ADD COLUMN paid_until timestamptz,ADD COLUMN featured boolean DEFAULT false, ADD COLUMN required_skills text[] NOT NULL DEFAULT '{}', ADD COLUMN required_certificate text NOT NULL DEFAULT '';
UPDATE jobs SET paid_until=due_at WHERE status='published';
CREATE TABLE skill_embeddings(hash text PRIMARY KEY,vector real[] NOT NULL);
CREATE TABLE match_results(job_id uuid REFERENCES jobs ON DELETE CASCADE,user_id uuid REFERENCES users ON DELETE CASCADE,score int NOT NULL,details jsonb NOT NULL,created_at timestamptz DEFAULT now(),PRIMARY KEY(job_id,user_id));
CREATE INDEX candidate_ranking ON match_results(user_id,score DESC);
CREATE TABLE background_tasks(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,kind text NOT NULL,ref uuid NOT NULL,attempts int NOT NULL DEFAULT 0,available_at timestamptz DEFAULT now(),UNIQUE(kind,ref));
CREATE FUNCTION queue_matching() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO background_tasks(kind,ref) VALUES (TG_ARGV[0],(to_jsonb(NEW)->>TG_ARGV[1])::uuid)
 ON CONFLICT(kind,ref) DO UPDATE SET attempts=0,available_at=now();
 RETURN NEW;
END $$;
CREATE TRIGGER match_job AFTER INSERT OR UPDATE ON jobs FOR EACH ROW EXECUTE FUNCTION queue_matching('job','id');
CREATE TRIGGER match_profile AFTER INSERT OR UPDATE ON candidate_profiles FOR EACH ROW EXECUTE FUNCTION queue_matching('profile','user_id');
CREATE TRIGGER match_listing AFTER INSERT OR UPDATE ON talent_listings FOR EACH ROW EXECUTE FUNCTION queue_matching('profile','user_id');
INSERT INTO moderation_cases(kind,target_id,city_id) SELECT DISTINCT 'job',j.id,j.city_id FROM job_reports r JOIN jobs j ON j.id=r.job_id WHERE r.status='pending';
UPDATE job_reports r SET case_id=m.id FROM moderation_cases m WHERE r.job_id=m.target_id AND r.status='pending';
CREATE FUNCTION report_case() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO moderation_cases(kind,target_id,city_id) SELECT 'job',j.id,CASE WHEN j.work_mode='remote' THEN c.city_id ELSE j.city_id END FROM jobs j JOIN companies c ON c.id=j.company_id WHERE j.id=NEW.job_id
 ON CONFLICT(kind,target_id) WHERE decision IS NULL DO UPDATE SET target_id=excluded.target_id RETURNING id INTO NEW.case_id;
 RETURN NEW;
END $$;
CREATE TRIGGER attach_case BEFORE INSERT ON job_reports FOR EACH ROW EXECUTE FUNCTION report_case();
