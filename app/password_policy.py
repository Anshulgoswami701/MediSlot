import secrets
import string


PASSWORD_MIN_LENGTH = 6
PASSWORD_MAX_LENGTH = 10
LOGIN_PASSWORD_MAX_LENGTH = 128
PASSWORD_REQUIREMENT = (
    "Password must be 6-10 characters and include uppercase, lowercase, and a number."
)


def is_valid_password(password):
    return (
        isinstance(password, str)
        and PASSWORD_MIN_LENGTH <= len(password) <= PASSWORD_MAX_LENGTH
        and any(character.isupper() for character in password)
        and any(character.islower() for character in password)
        and any(character.isdigit() for character in password)
    )


def generate_password():
    alphabet = string.ascii_letters + string.digits
    characters = [
        secrets.choice(string.ascii_uppercase),
        secrets.choice(string.ascii_lowercase),
        secrets.choice(string.digits),
    ]
    characters.extend(
        secrets.choice(alphabet)
        for _ in range(PASSWORD_MAX_LENGTH - len(characters))
    )
    secrets.SystemRandom().shuffle(characters)
    return "".join(characters)
