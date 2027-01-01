"use strict";
// Exact UTF-8 of telegraf.json for file-based use. The local simulator provided
// synthetic signals. Engineering units were taken from the test point map.
const loopbackSuite="{\n  \"cases\": [\n    {\n      \"address\": 0,\n      \"count\": 3,\n      \"expected\": 230.5,\n      \"fc\": 4,\n      \"id\": \"p001\",\n      \"name\": \"Voltage\",\n      \"order\": \"ABCD\",\n      \"reply\": \"000200000009010406436680008913\",\n      \"request\": \"000200000006010400000003\",\n      \"scale\": 1.0,\n      \"start\": 0,\n      \"tolerance\": 2.3049999999999998e-05,\n      \"transport\": \"tcp\",\n      \"type\": \"float32\",\n      \"unit\": \"V\",\n      \"unitId\": 1\n    },\n    {\n      \"address\": 0,\n      \"count\": 5,\n      \"expected\": -12.3,\n      \"fc\": 3,\n      \"id\": \"p002\",\n      \"name\": \"Temperature\",\n      \"order\": \"AB\",\n      \"reply\": \"00010000000D01030AFF85E2400001C01DFEFF\",\n      \"request\": \"000100000006010300000005\",\n      \"scale\": 0.1,\n      \"start\": 0,\n      \"tolerance\": 1.23e-13,\n      \"transport\": \"tcp\",\n      \"type\": \"int16\",\n      \"unit\": \"deg C\",\n      \"unitId\": 1\n    },\n    {\n      \"address\": 1,\n      \"count\": 5,\n      \"expected\": 123456.0,\n      \"fc\": 3,\n      \"id\": \"p003\",\n      \"name\": \"Counter\",\n      \"order\": \"CDAB\",\n      \"reply\": \"00010000000D01030AFF85E2400001C01DFEFF\",\n      \"request\": \"000100000006010300000005\",\n      \"scale\": 1.0,\n      \"start\": 0,\n      \"tolerance\": 1.23456e-09,\n      \"transport\": \"tcp\",\n      \"type\": \"uint32\",\n      \"unit\": \"ticks\",\n      \"unitId\": 1\n    },\n    {\n      \"address\": 2,\n      \"count\": 3,\n      \"expected\": 50.01,\n      \"fc\": 4,\n      \"id\": \"p004\",\n      \"name\": \"Frequency\",\n      \"order\": \"BA\",\n      \"reply\": \"000200000009010406436680008913\",\n      \"request\": \"000200000006010400000003\",\n      \"scale\": 0.01,\n      \"start\": 0,\n      \"tolerance\": 5.001e-13,\n      \"transport\": \"tcp\",\n      \"type\": \"uint16\",\n      \"unit\": \"Hz\",\n      \"unitId\": 1\n    },\n    {\n      \"address\": 3,\n      \"count\": 5,\n      \"expected\": -1234.56,\n      \"fc\": 3,\n      \"id\": \"p005\",\n      \"name\": \"Power\",\n      \"order\": \"DCBA\",\n      \"reply\": \"00010000000D01030AFF85E2400001C01DFEFF\",\n      \"request\": \"000100000006010300000005\",\n      \"scale\": 0.01,\n      \"start\": 0,\n      \"tolerance\": 1.23456e-11,\n      \"transport\": \"tcp\",\n      \"type\": \"int32\",\n      \"unit\": \"W\",\n      \"unitId\": 1\n    }\n  ],\n  \"name\": \"Synthetic Telegraf Modbus TCP loopback\",\n  \"version\": 1\n}\n";
const loopbackOutput={
  "schema": "modbus-observations/1",
  "suiteSha256": "7918cd7b2180c60bd0eec18aacf918845ddeb004dda4b72d68cbdc69074f1528",
  "run": "Telegraf 1.41.0 loopback",
  "readings": [
    {
      "id": "p001",
      "value": 230.5,
      "unit": "V"
    },
    {
      "id": "p002",
      "value": -12.3,
      "unit": "deg C"
    },
    {
      "id": "p003",
      "value": 123456,
      "unit": "ticks"
    },
    {
      "id": "p004",
      "value": 50.01,
      "unit": "Hz"
    },
    {
      "id": "p005",
      "value": -1234.56,
      "unit": "W"
    }
  ]
};
