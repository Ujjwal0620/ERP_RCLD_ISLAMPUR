export type FormValues = Record<string, unknown>;
export type SetField = (key: string, value: unknown) => void;
export type FieldProps = { form: FormValues; setField: SetField; disabled?: boolean };

export const text = (value: unknown) => value === undefined || value === null ? "" : String(value);
export const checkbox = (value: unknown) => value === true;
export const record = (value: unknown): FormValues => value && typeof value === "object" && !Array.isArray(value) ? value as FormValues : {};
