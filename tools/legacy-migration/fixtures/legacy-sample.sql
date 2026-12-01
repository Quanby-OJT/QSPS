-- MIG-5: a MADE-UP legacy database for building and testing the extraction
-- scripts before the real dump is handed over (PRD decision B3). Every name,
-- number and date below is invented. The real schema will differ: only
-- src/legacy-schema.ts and config/code-map.json change when it arrives.
--
-- Load into its own local database, never into QSPS:
--   LEGACY_DATABASE_URL=postgres://postgres@localhost:5432/legacy_sample pnpm load-fixture

DROP SCHEMA IF EXISTS legacy CASCADE;
CREATE SCHEMA legacy;
SET search_path TO legacy;

CREATE TABLE offices (
	office_id   integer PRIMARY KEY,
	office_code varchar(10) NOT NULL,
	office_name varchar(100) NOT NULL
);

CREATE TABLE services (
	svc_id   integer PRIMARY KEY,
	svc_code varchar(10) NOT NULL,
	svc_name varchar(100) NOT NULL,
	fee      numeric(10, 2) NOT NULL
);

-- Timestamps are local Manila time with no zone, as old PHP systems store them.
CREATE TABLE clients (
	client_id       integer PRIMARY KEY,
	full_name       varchar(150) NOT NULL,
	email           varchar(150),
	email_confirmed char(1) NOT NULL DEFAULT 'N',
	mobile_no       varchar(20),
	dob             date,
	sex             char(1),
	citizenship     varchar(60),
	pwd_hash        varchar(100)
);

CREATE TABLE appointments (
	appt_id     integer PRIMARY KEY,
	ref_no      varchar(30) NOT NULL,
	client_id   integer NOT NULL REFERENCES clients (client_id),
	office_id   integer NOT NULL REFERENCES offices (office_id),
	created_on  timestamp NOT NULL,
	appt_status varchar(12) NOT NULL
);

CREATE TABLE appointment_items (
	item_id     integer PRIMARY KEY,
	appt_id     integer NOT NULL REFERENCES appointments (appt_id),
	svc_id      integer NOT NULL REFERENCES services (svc_id),
	sched_start timestamp NOT NULL,
	sched_end   timestamp,
	amount      numeric(10, 2) NOT NULL,
	item_status varchar(12)
);

CREATE TABLE payments (
	pay_id     integer PRIMARY KEY,
	appt_id    integer NOT NULL REFERENCES appointments (appt_id),
	or_no      varchar(30) NOT NULL,
	pay_mode   varchar(12) NOT NULL,
	amount     numeric(10, 2) NOT NULL,
	pay_status varchar(12) NOT NULL,
	paid_on    timestamp NOT NULL
);

CREATE TABLE certificates (
	cert_id     integer PRIMARY KEY,
	cert_type   varchar(5) NOT NULL,
	cert_no     varchar(40) NOT NULL,
	issued_on   timestamp NOT NULL,
	office_id   integer NOT NULL REFERENCES offices (office_id),
	client_id   integer REFERENCES clients (client_id),
	holder_name varchar(150) NOT NULL,
	valid_until date,
	is_revoked  boolean NOT NULL DEFAULT false
);

INSERT INTO offices VALUES
	(1, 'MNL01', 'Sample Manila Office'),
	(2, 'CRK01', 'Sample Clark Office'),
	(3, 'XYZ99', 'Sample Closed Office');          -- not in the code map: reported, never guessed

INSERT INTO services VALUES
	(10, 'PE', 'Sample Physical Examination', 1500.00),
	(11, 'SAN', 'Sample Sanitary Permit', 2300.50);

INSERT INTO clients VALUES
	(100, 'Sample Client One',   'client.one@example.test',   'Y', '09170000001', '1985-06-30', 'F', 'Filipino', '$2y$10$madeuphashneverimported'),
	(101, 'Sample Client Two',   'client.two@example.test',   'N', NULL,          '1990-01-15', 'M', 'Filipino', NULL),
	(102, 'Sample Client Three', NULL,                        'N', '09170000003', NULL,         NULL, NULL,      NULL),
	(103, 'Sample Client Four',  'CLIENT.FOUR@EXAMPLE.TEST',  'Y', '0917-000-0004','1979-11-02', 'F', 'Japanese', NULL);

INSERT INTO appointments VALUES
	(500, 'OLD-2024-0001', 100, 1, '2024-05-02 10:15:00', 'DONE'),
	(501, 'OLD-2024-0002', 101, 2, '2024-06-01 08:00:00', 'CANCELLED'),
	(502, 'OLD-2024-0003', 103, 1, '2024-07-03 14:30:00', 'REFUNDED'),
	(503, 'OLD-2024-0004', 102, 1, '2024-08-01 09:00:00', 'ARCHIVED');   -- unknown status: reported

INSERT INTO appointment_items VALUES
	(5000, 500, 10, '2024-05-10 09:00:00', NULL,                  1500.00, 'RELEASED'),
	(5001, 500, 11, '2024-05-10 10:00:00', '2024-05-10 11:00:00', 2300.50, 'RELEASED'),
	(5002, 501, 10, '2024-06-05 13:00:00', '2024-06-05 14:00:00', 1500.00, NULL),
	(5003, 502, 10, '2024-07-10 09:00:00', NULL,                  1500.00, 'PENDING'),
	(5004, 503, 10, '2024-08-05 09:00:00', NULL,                  1500.00, 'PENDING');

INSERT INTO payments VALUES
	(9000, 500, 'OR-0001001', 'CASH',  3800.50, 'PAID',     '2024-05-02 10:30:00'),
	(9001, 502, 'OR-0001002', 'GCASH', 1500.00, 'REFUNDED', '2024-07-03 14:45:00'),
	(9002, 501, 'OR-0001003', 'CHEQUE',1500.00, 'PAID',     '2024-06-01 08:10:00');  -- unknown channel: kept as written

INSERT INTO certificates VALUES
	(7000, 'ICV', 'ICV/MNL/2024/0001', '2024-05-10 09:30:00', 1, 100, 'Sample Client One',  NULL,         false),
	(7001, 'SP',  'SP-CRK-2023-077',   '2023-07-01 00:00:00', 2, NULL, 'Sample Eatery',     '2024-06-30', false),
	(7002, 'ICV', 'ICV/MNL/2019/0042', '2019-03-14 10:15:00', 1, 103, 'Sample Client Four', NULL,         true),
	(7003, 'HC',  'HC-0005',           '2018-05-05 00:00:00', 1, 101, 'Sample Client Two',  NULL,         false);  -- no QSPS type: reported
