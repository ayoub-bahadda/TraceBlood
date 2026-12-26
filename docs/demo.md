# Demo

## A shop you can break

Six small services that call each other, with customers. Start TraceBlood with a short memory, so it learns quickly:

```sh
build/traceblood serve --now 15 --before 120
make shop                                 # in a second terminal; wait two minutes
touch /tmp/shop-faults/slow-database      # in a third: break it
rm /tmp/shop-faults/slow-database         # repair it
```

| Fault | What happens |
|---|---|
| `slow-database` | Every query takes 700 ms longer |
| `slow-code` | The checkout service itself gets slow |
| `loop` | Checkout asks stock 15 times instead of once |
| `rate-limit` | The model provider refuses calls |
| `bad-deploy` | Payments gets a new version that raises an error |
| `crash` | The stock service is killed |
| `busy` | Four times as many customers. Nothing is wrong, so nothing should be reported |

`make score` switches on each one and checks what TraceBlood says.

## A LiteLLM that costs nothing

```sh
make ai
```

A real LiteLLM with a pretend provider, and five invented people in three teams. Needs `uv` and Docker. For a minute
in every seven, one model refuses calls.
