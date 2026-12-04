INSERT INTO specialties (name, description)
VALUES
    ('General Practice', 'Primary care and general health consultations.'),
    ('Cardiology', 'Heart and cardiovascular health.')
ON DUPLICATE KEY UPDATE name = VALUES(name);

SET @general_practice_id = (
    SELECT id FROM specialties WHERE name = 'General Practice'
);
SET @cardiology_id = (
    SELECT id FROM specialties WHERE name = 'Cardiology'
);

INSERT INTO users (full_name, email, password_hash, role, phone)
VALUES
    (
        'MediSlot Demo Patient',
        'demo.patient@medislot.local',
        '{{DEMO_PASSWORD_HASH}}',
        'patient',
        '+910000000001'
    ),
    (
        'MediSlot Demo Doctor',
        'demo.doctor@medislot.local',
        '{{DEMO_PASSWORD_HASH}}',
        'doctor',
        '+910000000002'
    ),
    (
        'MediSlot Demo Admin',
        'demo.admin@medislot.local',
        '{{DEMO_PASSWORD_HASH}}',
        'admin',
        '+910000000003'
    )
ON DUPLICATE KEY UPDATE
    email = VALUES(email),
    password_hash = VALUES(password_hash);

SET @demo_patient_id = (
    SELECT id FROM users WHERE email = 'demo.patient@medislot.local'
);
SET @demo_doctor_user_id = (
    SELECT id FROM users WHERE email = 'demo.doctor@medislot.local'
);

INSERT INTO doctors (
    user_id,
    specialty_id,
    bio,
    consultation_fee,
    appointment_duration_minutes
)
VALUES (
    @demo_doctor_user_id,
    @general_practice_id,
    'A sample doctor profile for local development.',
    500.00,
    30
)
ON DUPLICATE KEY UPDATE
    specialty_id = VALUES(specialty_id),
    bio = VALUES(bio),
    consultation_fee = VALUES(consultation_fee),
    appointment_duration_minutes = VALUES(appointment_duration_minutes);

SET @demo_doctor_id = (
    SELECT id FROM doctors WHERE user_id = @demo_doctor_user_id
);

INSERT INTO doctor_availability (
    doctor_id,
    weekday,
    start_time,
    end_time,
    break_start,
    break_end
)
VALUES
    (@demo_doctor_id, 0, '09:00:00', '17:00:00', '12:00:00', '13:00:00'),
    (@demo_doctor_id, 1, '09:00:00', '17:00:00', '12:00:00', '13:00:00'),
    (@demo_doctor_id, 2, '09:00:00', '17:00:00', '12:00:00', '13:00:00'),
    (@demo_doctor_id, 3, '09:00:00', '17:00:00', '12:00:00', '13:00:00'),
    (@demo_doctor_id, 4, '09:00:00', '17:00:00', '12:00:00', '13:00:00')
ON DUPLICATE KEY UPDATE
    end_time = VALUES(end_time),
    break_start = VALUES(break_start),
    break_end = VALUES(break_end),
    is_available = TRUE;

SET @clinic_today = DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'));

DELETE FROM doctor_unavailable_dates
WHERE doctor_id = @demo_doctor_id
  AND reason = 'Sample unavailable date';

INSERT INTO doctor_unavailable_dates (doctor_id, unavailable_date, reason)
VALUES (@demo_doctor_id, DATE_ADD(@clinic_today, INTERVAL 30 DAY), 'Sample unavailable date')
ON DUPLICATE KEY UPDATE reason = VALUES(reason);

SET @sample_appointment_date = DATE_ADD(
    @clinic_today,
    INTERVAL IF(WEEKDAY(@clinic_today) >= 4, 7 - WEEKDAY(@clinic_today), 1) DAY
);
SET @sample_appointment_start = CONVERT_TZ(
    TIMESTAMP(@sample_appointment_date, '10:00:00'),
    '+05:30',
    '+00:00'
);

DELETE FROM appointments
WHERE doctor_id = @demo_doctor_id
  AND reason = 'Sample appointment for local development.';

INSERT INTO appointments (patient_id, doctor_id, start_at, end_at, status, reason)
SELECT
    @demo_patient_id,
    @demo_doctor_id,
    @sample_appointment_start,
    DATE_ADD(@sample_appointment_start, INTERVAL 30 MINUTE),
    'booked',
    'Sample appointment for local development.'
WHERE NOT EXISTS (
    SELECT 1
    FROM appointments
    WHERE doctor_id = @demo_doctor_id
      AND start_at = @sample_appointment_start
      AND status = 'booked'
);
