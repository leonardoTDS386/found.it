"""Conexão com o banco de dados"""

from sqlalchemy import event
from sqlalchemy.engine import Engine
from sqlmodel import Session, SQLModel, create_engine

from app.config import URL_BANCO

engine = create_engine(URL_BANCO, connect_args={"check_same_thread": False})


@event.listens_for(Engine, "connect")
def ativar_chaves_estrangeiras(conexao, _registro):
    """O SQLite só respeita chaves estrangeiras de essa função for ligada"""
    cursor = conexao.cursor()
    cursor.execute("PRAGMA foreign_keys = ON")
    cursor.close()

# Colunas acrescentadas depois da primeira versão da tabela 'usuarios'.
COLUNAS_NOVAS_DE_USUARIOS = {
    "pergunta_seguranca": "VARCHAR(120)",
    "resposta_seguranca_hash": "VARCHAR",
    "recuperacao_falhas": "INTEGER NOT NULL DEFAULT 0",
    "recuperacao_bloqueio_ate": "INTEGER NOT NULL DEFAULT 0",
}


def _acrescentar_colunas_novas():
    """Um foundit.db criado antes da recuperação de senha não tem as colunas novas.

    O create_all() não altera tabelas que já existem, então elas são acrescentadas aqui.
    """
    with engine.begin() as conexao:
        existentes = {
            linha[1] for linha in conexao.exec_driver_sql("PRAGMA table_info(usuarios)")
        }
        for nome, tipo in COLUNAS_NOVAS_DE_USUARIOS.items():
            if nome not in existentes:
                conexao.exec_driver_sql(f"ALTER TABLE usuarios ADD COLUMN {nome} {tipo}")


def criar_tabelas():
    """Cria as tabelas que ainda não existem"""
    SQLModel.metadata.create_all(engine)
    _acrescentar_colunas_novas()


def get_session():
    """Entrega uma sessão por requisição e depois a fecha"""
    with Session(engine) as session:
        yield session