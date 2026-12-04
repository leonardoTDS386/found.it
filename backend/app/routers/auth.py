"""Cadastro, login, refresh, logout e recuperação de senha."""

import time

from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session, select

from app.config import (
    BLOQUEIO_RECUPERACAO_SEGUNDOS,
    DURACAO_TOKEN_REFRESH,
    MAX_FALHAS_RECUPERACAO,
)
from app.database import get_session
from app.dependencies import usuario_atual
from app.models import Perfil, TokenRefresh, Usuario
from app.perguntas import PERGUNTAS_SEGURANCA
from app.schemas.auth import (
    LoginRequest,
    PerguntaRequest,
    PerguntaResponse,
    RedefinirSenhaRequest,
    RefreshRequest,
    TokenResponse,
)
from app.schemas.usuario import UsuarioCreate, UsuarioResponse
from app.security import (
    agora_utc,
    criar_token_acesso,
    gerar_token_refresh,
    hash_resposta,
    hash_senha,
    hash_token,
    verificar_resposta,
    verificar_senha,
)

router = APIRouter(prefix="/api/auth", tags=["Autenticação"])


def _emitir_tokens(usuario: Usuario, session: Session) -> TokenResponse:
    """Cria o par de tokens e guarda o hash do refresh no banco."""
    refresh = gerar_token_refresh()
    session.add(
        TokenRefresh(
            token_hash=hash_token(refresh),
            expira_em=agora_utc() + DURACAO_TOKEN_REFRESH,
            usuario_id=usuario.id,
        )
    )
    session.commit()
    return TokenResponse(
        access_token=criar_token_acesso(usuario.id, usuario.perfil.value),
        refresh_token=refresh,
    )


@router.post("/cadastro", response_model=UsuarioResponse, status_code=201)
def cadastrar(dados: UsuarioCreate, session: Session = Depends(get_session)):
    email = dados.email.lower()
    if session.exec(select(Usuario).where(Usuario.email == email)).first():
        raise HTTPException(status.HTTP_409_CONFLICT, "Já existe uma conta com esse e-mail.")

    campos = dados.model_dump(exclude={"senha", "email", "resposta_seguranca"})
    usuario = Usuario(
        **campos,
        email=email,
        senha_hash=hash_senha(dados.senha),
        resposta_seguranca_hash=hash_resposta(dados.resposta_seguranca),
        perfil=Perfil.usuario,      # nunca vem do cliente
    )
    session.add(usuario)
    session.commit()
    session.refresh(usuario)
    return usuario


@router.post("/login", response_model=TokenResponse)
def login(dados: LoginRequest, session: Session = Depends(get_session)):
    usuario = session.exec(
        select(Usuario).where(Usuario.email == dados.email.lower())
    ).first()
    # Mesma mensagem para e-mail inexistente e senha errada (não revela qual foi).
    if usuario is None or not verificar_senha(dados.senha, usuario.senha_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "E-mail ou senha incorretos.")
    return _emitir_tokens(usuario, session)


@router.post("/refresh", response_model=TokenResponse)
def renovar(dados: RefreshRequest, session: Session = Depends(get_session)):
    registro = session.exec(
        select(TokenRefresh).where(TokenRefresh.token_hash == hash_token(dados.refresh_token))
    ).first()
    if registro is None or registro.revogado or registro.expira_em < agora_utc():
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Refresh token inválido ou expirado.")

    registro.revogado = True        # cada refresh vale uma vez só
    session.add(registro)
    return _emitir_tokens(registro.usuario, session)


@router.post("/logout", status_code=204)
def sair(dados: RefreshRequest, session: Session = Depends(get_session)):
    registro = session.exec(
        select(TokenRefresh).where(TokenRefresh.token_hash == hash_token(dados.refresh_token))
    ).first()
    if registro is not None and not registro.revogado:
        registro.revogado = True
        session.add(registro)
        session.commit()


@router.get("/me", response_model=UsuarioResponse)
def meus_dados(usuario: Usuario = Depends(usuario_atual)):
    return usuario


# ---------- Recuperação de senha (pergunta de segurança) ----------
@router.get("/perguntas", response_model=list[str])
def listar_perguntas():
    """Perguntas de segurança que podem ser escolhidas no cadastro."""
    return PERGUNTAS_SEGURANCA


def _usuario_recuperavel(email: str, session: Session) -> Usuario:
    """Conta de usuário que tem pergunta de segurança. Administradores ficam de fora."""
    usuario = session.exec(select(Usuario).where(Usuario.email == email.lower())).first()
    if (
        usuario is None
        or usuario.perfil != Perfil.usuario
        or not usuario.pergunta_seguranca
        or not usuario.resposta_seguranca_hash
    ):
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Não encontramos uma conta com recuperação de senha para esse e-mail.",
        )
    return usuario


@router.post("/recuperar/pergunta", response_model=PerguntaResponse)
def pergunta_de_seguranca(dados: PerguntaRequest, session: Session = Depends(get_session)):
    """Passo 1: devolve a pergunta de segurança da conta."""
    usuario = _usuario_recuperavel(dados.email, session)
    return PerguntaResponse(pergunta=usuario.pergunta_seguranca)


@router.post("/recuperar/redefinir", status_code=204)
def redefinir_senha(dados: RedefinirSenhaRequest, session: Session = Depends(get_session)):
    """Passo 2: confere a resposta e troca a senha.

    Depois de várias respostas erradas seguidas, a conta fica bloqueada por um tempo.
    """
    usuario = _usuario_recuperavel(dados.email, session)

    agora = int(time.time())
    if usuario.recuperacao_bloqueio_ate > agora:
        minutos = (usuario.recuperacao_bloqueio_ate - agora + 59) // 60
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            f"Muitas tentativas incorretas. Tente novamente em {minutos} minuto(s).",
        )

    if not verificar_resposta(dados.resposta, usuario.resposta_seguranca_hash):
        usuario.recuperacao_falhas += 1
        bloqueou = usuario.recuperacao_falhas >= MAX_FALHAS_RECUPERACAO
        if bloqueou:
            usuario.recuperacao_falhas = 0
            usuario.recuperacao_bloqueio_ate = agora + BLOQUEIO_RECUPERACAO_SEGUNDOS
        session.add(usuario)
        session.commit()
        if bloqueou:
            raise HTTPException(
                status.HTTP_429_TOO_MANY_REQUESTS,
                "Muitas tentativas incorretas. Tente novamente em alguns minutos.",
            )
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Resposta incorreta.")

    usuario.senha_hash = hash_senha(dados.nova_senha)
    usuario.recuperacao_falhas = 0
    usuario.recuperacao_bloqueio_ate = 0
    session.add(usuario)

    # Quem estiver logado com a senha antiga precisa entrar de novo.
    sessoes = session.exec(
        select(TokenRefresh).where(
            TokenRefresh.usuario_id == usuario.id,
            TokenRefresh.revogado == False,  # noqa: E712
        )
    ).all()
    for sessao in sessoes:
        sessao.revogado = True
        session.add(sessao)

    session.commit()
