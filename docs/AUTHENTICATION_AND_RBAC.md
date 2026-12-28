# Authentication and RBAC

Passwords use salted scrypt. Legacy plain-text passwords remain login-compatible and are upgraded after successful login.

OTP codes are cryptographically generated, stored only as SHA-256 hashes, expire after 10 minutes, and allow five attempts.

Roles include `platform_super_admin`, `institute_owner`, `admin`, `teacher`, and `student`. Public signup can only create a student. Public institute registration creates a pending owner/institute. Platform roles cannot be public-selected.
