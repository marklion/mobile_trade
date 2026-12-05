*** Settings ***
Resource  ../api_base.resource
Resource  ../database.resource
Resource  ../rbac/rbac_curd.resource

*** Variables ***
${trade_admin_token}
${trade_other_admin_token}
&{trade_company}
&{trade_other_company}

*** Keywords ***
Prepare Trade Test Environment
    Trade Stuff Reset
    RBAC reset
    Company Reset
    ${trade_company}  Create One Company  trade_company_a
    ${trade_other_company}  Create One Company  trade_company_b
    ${trade_admin_token}  Login As Admin Of Company  ${trade_company}[id]  19912000001  trade_admin_a
    ${trade_other_admin_token}  Login As Admin Of Company  ${trade_other_company}[id]  19912000002  trade_admin_b
    Add Module To Company  ${trade_company}[id]  trade
    Add Module To Company  ${trade_other_company}[id]  trade
    Add Module To User  ${trade_admin_token}  19912000001  trade
    Add Module To User  ${trade_other_admin_token}  19912000002  trade
    Set Suite Variable  ${trade_company}
    Set Suite Variable  ${trade_other_company}
    Set Suite Variable  ${trade_admin_token}
    Set Suite Variable  ${trade_other_admin_token}

Clean Up Trade Test Environment
    Trade Stuff Reset
    RBAC reset
    Company Reset

Trade Stuff Reset
    Clear Table  trade_stuff

Add Trade Stuff
    [Arguments]  ${name}  ${token}=${trade_admin_token}  ${exception}=${False}  ${expect_load}=${None}
    ${req}  Create Dictionary  name=${name}
    IF  ${expect_load} != ${None}
        Set To Dictionary  ${req}  expect_load=${expect_load}
    END
    ${resp}  Req to Server  /trade/add_stuff  ${token}  ${req}  exception=${exception}
    RETURN  ${resp}

Get Trade Stuff
    [Arguments]  ${token}=${trade_admin_token}  ${page}=${-1}
    ${resp}  Req Get to Server  /trade/get_stuff  ${token}  stuff  ${page}
    RETURN  ${resp}

Update Trade Stuff
    [Arguments]  ${id}  ${name}  ${token}=${trade_admin_token}  ${exception}=${False}  ${expect_load}=${None}
    ${req}  Create Dictionary  id=${id}  name=${name}
    IF  ${expect_load} != ${None}
        Set To Dictionary  ${req}  expect_load=${expect_load}
    END
    ${resp}  Req to Server  /trade/update_stuff  ${token}  ${req}  exception=${exception}
    RETURN  ${resp}

Delete Trade Stuff
    [Arguments]  ${id}  ${token}=${trade_admin_token}  ${exception}=${False}
    ${req}  Create Dictionary  id=${id}
    ${resp}  Req to Server  /trade/delete_stuff  ${token}  ${req}  exception=${exception}
    RETURN  ${resp}
