import unittest
from unittest.mock import patch

from app.password_policy import generate_password, is_valid_password
from scripts.create_admin import create_admin


class CreateAdminTests(unittest.TestCase):
    def test_create_admin_accepts_passwords_at_both_length_limits(self):
        for password in ("Abcdef123456", "Abcdef123456" + "X" * 116):
            with self.subTest(length=len(password)):
                with patch("scripts.create_admin.mysql.connector.connect") as connect:
                    email = create_admin("MediSlot Admin", "ADMIN@example.com", password)

                self.assertEqual(email, "admin@example.com")
                connect.return_value.commit.assert_called_once_with()

    def test_create_admin_rejects_passwords_outside_length_limits(self):
        for password in ("Abc12", "Abcdef123456" + "X" * 117, "abcdef123456", "ABCDEF123456", "Abcdefghijkl"):
            with self.subTest(length=len(password)):
                with patch("scripts.create_admin.mysql.connector.connect") as connect:
                    with self.assertRaisesRegex(ValueError, "12-128 characters"):
                        create_admin("MediSlot Admin", "admin@example.com", password)

                connect.assert_not_called()

    def test_generated_passwords_meet_the_new_policy(self):
        for _ in range(10):
            self.assertTrue(is_valid_password(generate_password()))


if __name__ == "__main__":
    unittest.main()
