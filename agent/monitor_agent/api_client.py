import requests

from .models import CheckResult, ManualCheckRequest, SendOutcome, SendResult, ServiceConfig

DISCARD_STATUS_CODES = {400, 404, 409}


class ApiError(Exception):
    pass


def extract_error_message(response: requests.Response) -> str:
    try:
        return response.json()["error"]["message"]
    except (ValueError, KeyError, TypeError):
        return response.text[:200]


def parse_service_config(item: dict) -> ServiceConfig:
    return ServiceConfig(
        id=int(item["id"]),
        name=str(item["name"]),
        host=str(item["host"]),
        port=int(item["port"]),
        interval_seconds=int(item["interval_seconds"]),
    )


def parse_check_request(data: dict) -> ManualCheckRequest:
    return ManualCheckRequest(request_id=int(data["request_id"]), service=parse_service_config(data["service"]))


class ApiClient:
    def __init__(self, base_url: str, token: str, timeout_seconds: float = 5.0) -> None:
        self._base_url = base_url.rstrip("/")
        self._timeout_seconds = timeout_seconds
        self._session = requests.Session()
        self._session.headers.update(
            {"Authorization": f"Bearer {token}", "User-Agent": "monitor-agent/1.0"}
        )

    def fetch_services(self) -> list[ServiceConfig]:
        try:
            response = self._session.get(f"{self._base_url}/agent/services", timeout=self._timeout_seconds)
        except requests.RequestException as error:
            raise ApiError(f"API inacessível: {error.__class__.__name__}") from error

        if response.status_code == 401:
            raise ApiError("Token do agente recusado pela API (401)")
        if response.status_code != 200:
            raise ApiError(f"API respondeu {response.status_code}: {extract_error_message(response)}")

        try:
            return [parse_service_config(item) for item in response.json()]
        except (ValueError, KeyError, TypeError) as error:
            raise ApiError(f"Resposta de configuração inválida: {error}") from error

    def send_result(self, result: CheckResult) -> SendResult:
        try:
            response = self._session.post(
                f"{self._base_url}/agent/results",
                json=result.to_payload(),
                timeout=self._timeout_seconds,
            )
        except requests.RequestException as error:
            return SendResult(SendOutcome.RETRY, f"API inacessível: {error.__class__.__name__}")

        if response.status_code == 201:
            return SendResult(SendOutcome.SENT)
        if response.status_code in DISCARD_STATUS_CODES:
            return SendResult(SendOutcome.DISCARDED, f"{response.status_code}: {extract_error_message(response)}")
        return SendResult(SendOutcome.RETRY, f"{response.status_code}: {extract_error_message(response)}")

    def close(self) -> None:
        self._session.close()
