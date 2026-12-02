# 오류 관측성 계약

- `/api/healthz`는 프로세스 생존만 확인하고 고객 데이터나 오류 본문을 반환하지 않는다.
- `/api/readyz`는 DB 연결(`checks.supabase`)과 로그인 서버(`checks.supabaseAuth`)를 따로 `ok`/`failed`로 반환한다. 둘 중 하나라도 실패하면 HTTP 503이다. 연결 예외와 쿼리 오류는 `logOperationalEvent`에 허용된 상태 정보만 남긴다.
- 웹·모바일 `/api/readyz`의 Supabase probe는 2초 `AbortController` timeout을 사용해 provider hang이 장애 감지를 지연시키지 않도록 한다.
- `apps/mobile`도 동일한 `/api/healthz`·`/api/readyz` 계약을 제공해 `petmanager-app` Vercel 프로젝트를 별도로 확인할 수 있다.
- 운영 로그에는 bearer/access/refresh token, 비밀번호, 전화번호, 이메일, 원본 요청 본문, 데이터베이스 오류 상세를 넣지 않는다.
- 로그 수집·보존·알림 대상은 Vercel/호스팅 운영 계정 readback으로 확정해야 한다. 코드의 `console.error` 출력만으로 알림 수신을 완료로 보지 않는다.
- Supabase 외부에서 실행되는 GitHub Actions의 `PetManager Supabase availability`가 PC·모바일의 readiness를 검사한다. 첫 실패 후 10초 뒤에도 검사에 실패하면 워크플로 실행이 실패한다. 양쪽 운영 배포에서 `node scripts/check-production-endpoints.cjs --require-supabase-auth`가 통과한 다음 저장소 변수 `PETMANAGER_SUPABASE_MONITOR_ENABLED=true`를 설정한다. 담당자의 GitHub Actions 실패 알림 설정을 확인하고, `verify_notification=true`로 수동 실행해 실제 테스트 알림 수신을 확인한다. 예정 실행은 5분 간격이며 GitHub 실행 대기 시간만큼 늦어질 수 있다. 수신 시험은 운영 Auth나 DB를 건드리지 않는다.
- 장애 대응 절차는 [incident-response-runbook.md](./incident-response-runbook.md)를 따른다.
- 관리자 감사 로그는 `/admin/audit`와 `GET /api/admin/audit-events`에서 최대 100건의 주체·작업·대상·시각만 조회한다. `previous_payload`, `next_payload`, 사용자 에이전트와 메시지 원문은 관리자 화면/API 응답에 포함하지 않는다.
