# Paystack initialization ambiguity recovery

## Scope

This change protects training registration, workshop booking, and souvenir order checkout from creating a second payment attempt after an ambiguous Paystack initialization outcome.

## Failure being handled

The application creates a local `Payment` row before calling Paystack. The provider may accept the initialization request while the application times out, loses the response, or fails to persist the returned authorization URL. A local network/response error is not proof that Paystack rejected the request.

Previously, the catch blocks marked the local payment `FAILED`. The next customer retry could then create a new reference and a second provider transaction even though the first one may exist.

## Implemented behavior

- Keep the local payment in `PENDING` when the outcome is ambiguous: network failures, timeouts, malformed responses, provider 5xx responses, duplicate-reference responses, or failure to persist a successful initialization response.
- Mark the attempt `FAILED` only when Paystack returns a definitive non-duplicate 4xx rejection, which confirms the initialization request was rejected.
- Do not issue a new payment attempt while that pending record exists.
- If the authorization URL was persisted, return the existing checkout as before.
- If the authorization URL is missing after an ambiguous outcome, return HTTP 409 with the original payment reference and instruct the customer not to pay again.
- For a definitive provider rejection, return a safe 400 response and allow a new attempt.
- Log only the local payment ID, reference, error name, and error code. Do not expose raw provider/network errors to the customer.
- Apply the same behavior to training, workshops, and souvenirs.

## Why this is deliberately conservative

Paystack documents transaction references as unique and documents duplicate-reference errors. Its Verify Transaction endpoint is the supported way to check a transaction by reference. The current integration does not provide a documented idempotency key for transaction initialization, nor does the Verify response guarantee that the original authorization URL can be recovered.

Therefore, this change does **not** automatically retry initialization using a new reference or assume that a missing verification result proves the original request was never accepted. It only releases an attempt when the provider explicitly rejects it with a non-duplicate 4xx response. That would risk duplicate charges.

Provider references requiring reconciliation must be checked in Paystack (or through a controlled server-side verification/reconciliation operation) before an operator resolves the local pending attempt.

References:
- https://paystack.com/docs/api/transaction/
- https://paystack.com/docs/api/errors/transaction/

## Remaining limitations

- This does not add an operator reconciliation screen or automated reconciliation worker.
- This does not remove the separate concurrency risk where simultaneous requests create multiple pending payments before the pending-payment unique index is deployed.
- This does not reconcile historical pending payments.
- It does not authorize marking a payment failed based solely on a client timeout or customer report.

## Validation

The unit tests cover the recovery-state policy and the customer-facing safety message. CI must validate the backend suite before merge. No production data, schema, or provider transactions are changed by this code.
