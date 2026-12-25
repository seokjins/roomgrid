# RoomGrid 데이터 백업과 복구 (비용 0원)

`.github/workflows/supabase-backup.yml` 이 하는 일

- **화·금 03:17 (한국 시간):** DB 전체(회원 계정, 저장한 방, 공유 링크, 문의게시판, 상품)를 압축해 GitHub Actions Artifact에 30일 보관
- **나머지 날 03:17:** DB에 가벼운 조회 1번 (7일 비활동 일시 정지 예방)
- **수동 실행:** GitHub 저장소 → Actions → `Supabase 백업` → `Run workflow`

## 1. 켜는 방법 (1분)

1. [Supabase 대시보드](https://supabase.com/dashboard/project/_?showConnect=true&method=session)에서 `Connect` → **Session pooler** 주소를 복사합니다.
   - 모양: `postgresql://postgres.프로젝트ID:[YOUR-PASSWORD]@….pooler.supabase.com:5432/postgres`
   - **Direct connection(`db.….supabase.co`)은 쓰지 마세요.** IPv6 전용이라 GitHub Actions에서 연결되지 않습니다. 포트가 `6543`인 Transaction pooler도 쓰지 않습니다.
2. `[YOUR-PASSWORD]`를 대괄호까지 지우고 DB 비밀번호로 바꿉니다.
   - 비밀번호를 모르면 Supabase → Database → Settings에서 재설정합니다. 앱은 이 비밀번호를 쓰지 않아 영향이 없습니다.
   - 비밀번호에 `@ # / ? : %` 가 있으면 주소가 깨집니다. 영문과 숫자로만 재설정하는 것이 가장 쉽습니다.
3. GitHub 저장소 → Settings → Secrets and variables → Actions → `New repository secret`에서 등록합니다.

| 이름 | 값 | 필요한 때 |
| --- | --- | --- |
| `SUPABASE_DB_URL` | 2번에서 만든 주소 | 항상 |
| `BACKUP_PASSPHRASE` | 직접 정한 긴 암호 (20자 이상) | **저장소가 공개(Public)일 때 필수** |

4. Actions → `Supabase 백업` → `Run workflow`를 한 번 눌러 초록색이 되는지 확인합니다.

> **왜 암호가 필요한가요?** 공개 저장소의 Artifact는 GitHub에 로그인한 다른 사람도 내려받을 수 있습니다. 백업에는 회원 이메일과 비밀글이 있으므로, 공개 저장소에서는 암호가 없으면 백업을 만들지 않고 실패로 알립니다. 저장소를 비공개(Private)로 바꾸면 `SUPABASE_DB_URL` 하나로 충분합니다. 암호 없이 만든 백업이 남아 있는 동안에는 저장소를 다시 공개로 바꾸지 마세요.
>
> **`BACKUP_PASSPHRASE`는 비밀번호 관리 앱에 꼭 따로 적어 두세요.** GitHub에서는 다시 볼 수 없고, 잊으면 백업을 열 수 없습니다.

## 2. 비상 시 복구

준비물: [PostgreSQL 17](https://www.postgresql.org/download/windows/)의 최신 `psql`, Windows는 Git Bash (`gpg`와 `gunzip`이 들어 있음)

1. Actions → 성공한 실행 → 아래쪽 Artifacts에서 파일을 받아 압축(zip)을 풉니다.
2. 복구할 DB의 Session pooler 주소를 준비합니다. 기존 프로젝트가 살아 있으면 그 주소, 없으면 새 Supabase 프로젝트(서울 리전)의 주소입니다.
3. Git Bash에서 실행합니다. (파일 이름은 받은 것으로 바꾸세요)

```bash
# 암호화된 파일(.gpg)일 때만: BACKUP_PASSPHRASE 입력
gpg -o roomgrid.sql.gz -d roomgrid-20260101-0317.sql.gz.gpg

# 압축 풀기
gunzip roomgrid.sql.gz

# 되살리기. 도중에 오류가 나면 아무것도 바뀌지 않음
psql "postgresql://postgres.프로젝트ID:비밀번호@….pooler.supabase.com:5432/postgres" \
  -v ON_ERROR_STOP=1 --single-transaction -f roomgrid.sql
```

**주의:** 앱의 표(`public`)는 **백업한 시점으로 통째로 바뀝니다.** 그 뒤에 저장된 방과 글은 사라지므로, 살아 있는 DB라면 먼저 수동 백업을 한 번 받아 두세요. 백업한 뒤 탈퇴한 회원의 계정도 되살아나므로 다시 지워야 합니다.

### 새 프로젝트로 옮겼을 때만 할 일

- Vercel의 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`를 새 값으로 바꾸고 다시 배포
- Supabase → Authentication에서 Google 로그인과 Redirect URLs 다시 설정 (설정은 백업에 들어 있지 않음)
- GitHub Secret `SUPABASE_DB_URL`을 새 주소로 교체

회원의 이메일, 비밀번호, 관리자 패스키는 그대로 쓸 수 있고, 다시 로그인만 하면 됩니다.

## 3. 알아 둘 점

- 공개 저장소에 60일 동안 커밋이 없으면 GitHub이 예약 실행을 끕니다. 메일이 오면 Actions에서 `Enable workflow`를 누르세요.
- Supabase는 일시 정지 기준을 정확한 숫자로 공개하지 않으므로(보통 매일 몇 번의 요청이면 충분하다고 안내) 이 조회가 정지를 완전히 보장하지는 않습니다. 정지 예고 메일이 오면 대시보드에 한 번 접속하세요. 정지되어도 1년 안에는 `Resume project`로 데이터까지 되살릴 수 있습니다.
- DB 주소와 비밀번호는 Secret에만 넣고 코드, 채팅, 문서에 적지 마세요.
