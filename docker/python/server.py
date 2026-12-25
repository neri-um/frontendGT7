#!/usr/bin/env python3
"""Microservicio Python de referencia para el contrato de benchmark.

Esta implementación ligera se usa como respaldo en docker-compose y en los
tests de integración mientras el equipo del microservicio Python publica su
propia imagen. Solo usa la biblioteca estándar y respeta el contrato común:
GET /health, GET /api/v1/algorithms y POST /api/v1/benchmark.
"""

from __future__ import annotations

import json
import os
import random
import statistics
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Callable
from urllib.parse import urlparse

LANGUAGE = "python"
RUNS = 5
FIBONACCI_MODULUS = 1_000_000_007

Algorithm = tuple[Callable[[int], Any], Callable[[Any], Any], int]


class ApiError(Exception):
    """Error esperado que se devuelve como JSON con un código HTTP."""

    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


def make_sort_input(size: int) -> list[int]:
    return [random.randint(-(2**31), 2**31 - 1) for _ in range(size)]


def merge_sort(values: list[int]) -> list[int]:
    if len(values) < 2:
        return values

    middle = len(values) // 2
    left = merge_sort(values[:middle])
    right = merge_sort(values[middle:])
    result: list[int] = []
    left_index = 0
    right_index = 0

    while left_index < len(left) and right_index < len(right):
        if left[left_index] <= right[right_index]:
            result.append(left[left_index])
            left_index += 1
        else:
            result.append(right[right_index])
            right_index += 1

    result.extend(left[left_index:])
    result.extend(right[right_index:])
    return result


def quick_sort(values: list[int]) -> list[int]:
    if len(values) < 2:
        return values

    pivot = values[len(values) // 2]
    lower = [value for value in values if value < pivot]
    equal = [value for value in values if value == pivot]
    greater = [value for value in values if value > pivot]
    return quick_sort(lower) + equal + quick_sort(greater)


def insertion_sort(values: list[int]) -> list[int]:
    result = list(values)

    for index in range(1, len(result)):
        current = result[index]
        position = index - 1

        while position >= 0 and result[position] > current:
            result[position + 1] = result[position]
            position -= 1

        result[position + 1] = current

    return result


def selection_sort(values: list[int]) -> list[int]:
    result = list(values)

    for index in range(len(result) - 1):
        minimum = index

        for candidate in range(index + 1, len(result)):
            if result[candidate] < result[minimum]:
                minimum = candidate

        if minimum != index:
            result[index], result[minimum] = result[minimum], result[index]

    return result


def fibonacci(size: int) -> int:
    if size < 2:
        return size

    previous, current = 0, 1

    for _ in range(2, size + 1):
        previous, current = current, (previous + current) % FIBONACCI_MODULUS

    return current


def make_matmul_input(size: int) -> tuple[list[list[float]], list[list[float]]]:
    return (
        [[random.random() for _ in range(size)] for _ in range(size)],
        [[random.random() for _ in range(size)] for _ in range(size)],
    )


def matmul(data: tuple[list[list[float]], list[list[float]]]) -> list[list[float]]:
    left, right = data
    size = len(left)
    product = [[0.0] * size for _ in range(size)]

    for row in range(size):
        for column in range(size):
            total = 0.0

            for index in range(size):
                total += left[row][index] * right[index][column]

            product[row][column] = total

    return product


ALGORITHMS: dict[str, Algorithm] = {
    "mergesort": (make_sort_input, merge_sort, 1_000_000),
    "quicksort": (make_sort_input, quick_sort, 1_000_000),
    "insertionsort": (make_sort_input, insertion_sort, 50_000),
    "selectionsort": (make_sort_input, selection_sort, 50_000),
    "fibonacci": (lambda size: size, fibonacci, 1_000_000),
    "matmul": (make_matmul_input, matmul, 200),
}


def run_benchmark(algorithm_name: str, size: int) -> dict[str, Any]:
    algorithm = ALGORITHMS.get(algorithm_name)

    if algorithm is None:
        available = ", ".join(ALGORITHMS)
        raise ApiError(
            400,
            "INVALID_ALGORITHM",
            f"algorithm must be one of: {available}",
        )

    prepare, run, max_size = algorithm

    if not isinstance(size, int) or isinstance(size, bool) or size < 1 or size > max_size:
        raise ApiError(
            400,
            "INVALID_SIZE",
            f"size must be an integer between 1 and {max_size}",
        )

    samples_ms: list[float] = []

    for _ in range(RUNS):
        data = prepare(size)
        started_at = time.perf_counter_ns()
        run(data)
        elapsed_ms = (time.perf_counter_ns() - started_at) / 1_000_000
        samples_ms.append(elapsed_ms)

    return {
        "language": LANGUAGE,
        "algorithm": algorithm_name,
        "size": size,
        "timeMs": max(statistics.median(samples_ms), 0.000001),
        "runs": RUNS,
    }


def parse_benchmark_request(raw_body: bytes) -> tuple[str, int]:
    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise ApiError(400, "INVALID_JSON", "request body must be a valid JSON object") from error

    if not isinstance(payload, dict):
        raise ApiError(400, "INVALID_JSON", "request body must be a valid JSON object")

    algorithm = payload.get("algorithm")
    size = payload.get("size")

    if not isinstance(algorithm, str) or not algorithm.strip():
        raise ApiError(400, "INVALID_ALGORITHM", "algorithm is required")

    if not isinstance(size, int) or isinstance(size, bool):
        raise ApiError(400, "INVALID_SIZE", "size must be an integer")

    return algorithm.strip().lower(), size


class BenchmarkHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:
        return

    def send_json(self, status: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        path = urlparse(self.path).path

        if path == "/health":
            self.send_json(200, {"status": "UP"})
            return

        if path == "/api/v1/algorithms":
            self.send_json(200, {"algorithms": list(ALGORITHMS)})
            return

        self.send_json(404, {"error": {"code": "NOT_FOUND", "message": "route not found"}})

    def do_POST(self) -> None:
        path = urlparse(self.path).path

        if path != "/api/v1/benchmark":
            self.send_json(404, {"error": {"code": "NOT_FOUND", "message": "route not found"}})
            return

        try:
            content_length = int(self.headers.get("Content-Length", "0"))
            raw_body = self.rfile.read(content_length)
            algorithm, size = parse_benchmark_request(raw_body)
            self.send_json(200, run_benchmark(algorithm, size))
        except ApiError as error:
            self.send_json(
                error.status,
                {"error": {"code": error.code, "message": error.message}},
            )
        except Exception:
            self.send_json(
                500,
                {"error": {"code": "INTERNAL_SERVER_ERROR", "message": "internal server error"}},
            )


class BenchmarkServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def main() -> None:
    try:
        port = int(os.environ.get("PORT", "8000"))
    except ValueError:
        port = 8000

    host = os.environ.get("HOST", "0.0.0.0")
    server = BenchmarkServer((host, port), BenchmarkHandler)

    print(f"Servicio Python de benchmark escuchando en http://{host}:{port}", flush=True)

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
