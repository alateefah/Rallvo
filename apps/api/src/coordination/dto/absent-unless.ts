import { registerDecorator, type ValidationArguments } from 'class-validator';

/** The property may only be present when `allowed` accepts the object (cross-field rule). */
export function AbsentUnless<T extends object>(allowed: (obj: T) => boolean, message: string) {
  return (target: object, propertyName: string) => {
    registerDecorator({
      name: 'absentUnless',
      target: target.constructor,
      propertyName,
      validator: {
        validate: (value: unknown, args: ValidationArguments) =>
          value === undefined || allowed(args.object as T),
        defaultMessage: () => message,
      },
    });
  };
}
