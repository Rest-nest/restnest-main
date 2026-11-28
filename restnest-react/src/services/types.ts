export interface EmailParams {
  name: string;
  email: string;
  phone?: string;
  checkInDate?: string;
  checkOutDate?: string;
  guests?: number;
  propertyTitle?: string;
  message?: string | null;
  subject?: string;
  type?: string;
}
