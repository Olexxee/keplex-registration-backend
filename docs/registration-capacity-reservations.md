# Training registration capacity reservations

## Reservation policy

For programmes with a configured capacity, both `PENDING` and `PAID` registrations occupy a seat. `CANCELLED` and `EXPIRED` registrations do not.

This is deliberately conservative: a pending registration reserves capacity so two concurrent checkouts cannot both sell the final seat. Cancellation releases the seat. Payment settlement changes `PENDING` to `PAID` without changing the number of occupied seats.

## Concurrency control

Capacity checks acquire a PostgreSQL row lock on the relevant `TrainingProgram` row before counting reservations and creating a new registration. Competing checkout transactions for the same programme serialize on that row. Different programmes remain independent.

The integration test runs two competing reservations against a capacity-one programme and asserts that exactly one succeeds.

## Operational limitation

There is no automatic registration expiry job in this service. A pending registration therefore continues to reserve a seat until it is paid, cancelled by an administrator, or expired by a future explicitly defined lifecycle process. Do not invent a timeout or expire a registration while its Paystack payment outcome is unresolved. This trade-off prevents overbooking but can temporarily hold seats for abandoned checkouts.

## Scope

No schema migration or production data mutation is required. The lock and reservation count are applied only to programmes with a non-null capacity.
