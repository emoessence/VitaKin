const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const PASSWORD_MIN_LENGTH = 8;

export function validateEmail(email: string): string | undefined {
  if (!email.trim()) return "Enter your email address.";
  if (!EMAIL_PATTERN.test(email.trim())) return "Enter a valid email, like name@example.com.";
  return undefined;
}

export function validateNewPassword(password: string): string | undefined {
  if (!password) return "Create a password.";
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  return undefined;
}

export function validateName(name: string): string | undefined {
  if (!name.trim()) return "Enter a name.";
  return undefined;
}

export function validateSex(sex: string | null): string | undefined {
  if (!sex) return "Choose an option.";
  return undefined;
}

export function validateDateOfBirth(date: Date | null): string | undefined {
  if (!date) return "Choose a date of birth.";
  if (date.getTime() > Date.now()) return "Date of birth cannot be in the future.";
  return undefined;
}
