export interface AdminUser {
  uid: string;
  email: string | null;
  disabled: boolean;
  isAdmin: boolean;
  emailVerified: boolean;
  createdAt: string;
}
